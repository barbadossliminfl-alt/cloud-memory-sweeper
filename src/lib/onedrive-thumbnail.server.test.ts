import { afterEach, describe, expect, it, vi } from "vitest";
import { graph } from "./onedrive.server";
import { oneDriveThumbnail } from "./onedrive-thumbnail.server";

vi.mock("./onedrive.server", () => ({ graph: vi.fn() }));
afterEach(() => { vi.resetAllMocks(); vi.useRealTimers(); });

describe("OneDrive thumbnail recovery", () => {
  it("tries a smaller real poster when Microsoft video processing fails", async () => {
    vi.mocked(graph).mockResolvedValueOnce(new Response('{"error":{"InnerError":{"Code":"VideoProcessing_FFFFFFFF"}}}', { status: 500 }))
      .mockResolvedValueOnce(new Response(new Uint8Array([4, 5]), { headers: { "Content-Type": "image/jpeg" } }));
    const response = await oneDriveThumbnail("user", "video", "large");
    expect(response.status).toBe(200);
    expect([...new Uint8Array(await response.arrayBuffer())]).toEqual([4, 5]);
    expect(vi.mocked(graph).mock.calls[1]?.[1]).toContain("/medium/content");
  });
  it("reports unavailable video media without passing through a Microsoft 500", async () => {
    vi.mocked(graph).mockImplementation(async () => new Response('VideoProcessing_FFFFFFFF', { status: 500 }));
    const response = await oneDriveThumbnail("user", "video", "large");
    expect(response.status).toBe(422);
    expect(await response.text()).toContain("VideoProcessing_FFFFFFFF");
    expect(graph).toHaveBeenCalledTimes(2);
  });
  it("passes Microsoft's 59-second cooldown without immediately retrying", async () => {
    vi.mocked(graph).mockResolvedValue(new Response('throttledRequest', { status: 429, headers: { "Retry-After": "59" } }));
    const response = await oneDriveThumbnail("user", "file", "large");
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("59");
    expect(graph).toHaveBeenCalledTimes(1);
  });
  it("recovers a temporary general 500 rather than treating it as a video error", async () => {
    vi.useFakeTimers();
    vi.mocked(graph).mockResolvedValueOnce(new Response("generalException", { status: 500 }))
      .mockResolvedValueOnce(new Response("real thumbnail"));
    const pending = oneDriveThumbnail("user", "file", "large");
    await vi.runAllTimersAsync();
    expect(await (await pending).text()).toBe("real thumbnail");
    expect(graph).toHaveBeenCalledTimes(2);
  });
  it("recovers a temporary 502 and returns the actual thumbnail bytes", async () => {
    vi.useFakeTimers();
    vi.mocked(graph).mockResolvedValueOnce(new Response("Bad gateway", { status: 502 }))
      .mockResolvedValueOnce(new Response(new Uint8Array([1, 2, 3]), { headers: { "Content-Type": "image/png" } }));
    const pending = oneDriveThumbnail("user", "file!1", "large");
    await vi.runAllTimersAsync();
    const response = await pending;
    expect(response.status).toBe(200);
    expect([...new Uint8Array(await response.arrayBuffer())]).toEqual([1, 2, 3]);
    expect(graph).toHaveBeenCalledTimes(2);
  });
  it("retries a broken upstream image stream before sending a response", async () => {
    vi.useFakeTimers();
    const broken = new Response("image");
    vi.spyOn(broken, "arrayBuffer").mockRejectedValue(new TypeError("terminated"));
    vi.mocked(graph).mockResolvedValueOnce(broken).mockResolvedValueOnce(new Response("good image"));
    const pending = oneDriveThumbnail("user", "file", "large");
    await vi.runAllTimersAsync();
    expect(await (await pending).text()).toBe("good image");
    expect(graph).toHaveBeenCalledTimes(2);
  });
  it("keeps a permanent provider failure and does not retry", async () => {
    vi.mocked(graph).mockResolvedValue(new Response("itemNotFound", { status: 404 }));
    const response = await oneDriveThumbnail("user", "file", "large");
    expect(response.status).toBe(404);
    expect(await response.text()).toContain("itemNotFound");
    expect(graph).toHaveBeenCalledTimes(1);
  });
  it("bounds retries when OneDrive stays unavailable", async () => {
    vi.useFakeTimers();
    vi.mocked(graph).mockImplementation(async () => new Response("Bad gateway", { status: 502 }));
    const pending = oneDriveThumbnail("user", "file", "large");
    await vi.runAllTimersAsync();
    expect((await pending).status).toBe(502);
    expect(graph).toHaveBeenCalledTimes(3);
  });
  it("does not retry a disconnected account", async () => {
    vi.mocked(graph).mockRejectedValue(new Error("ONEDRIVE_NOT_CONNECTED"));
    expect((await oneDriveThumbnail("user", "file", "large")).status).toBe(401);
    expect(graph).toHaveBeenCalledTimes(1);
  });
});