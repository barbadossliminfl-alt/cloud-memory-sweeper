import { afterEach, expect, it, vi } from "vitest";
import { scanOneDrive } from "./onedrive-source";
import { hashImage } from "./hash";
import type { OdFolder } from "../onedrive.functions";

vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: { getSession: async () => ({ data: { session: { access_token: "test" } } }) } } }));
vi.mock("../fresh-token", () => ({ freshUrl: (url: string) => url }));
vi.mock("../onedrive.functions", () => ({ trashOneDriveItems: vi.fn(), oneDriveDeltaPage: vi.fn() }));
vi.mock("./hash", () => ({ hashImage: vi.fn() }));
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.resetAllMocks(); });

const folder: OdFolder = { id: "root", name: "OneDrive", path: "OneDrive", count: 2, total: 2, children: [], items: [
  { id: "a", name: "clip.mp4", kind: "video", hash: "a", size: 100, width: 10, height: 10, modified: 0, downloadUrl: "" },
  { id: "b", name: "clip copy.mp4", kind: "video", hash: "b", size: 100, width: 10, height: 10, modified: 0, downloadUrl: "" },
] };

it("pauses scan requests for Microsoft's full cooldown and resumes with real fingerprints", async () => {
  vi.useFakeTimers();
  const fetcher = vi.fn().mockResolvedValueOnce(new Response("busy", { status: 429, headers: { "Retry-After": "59" } }))
    .mockImplementation(async () => new Response("image"));
  vi.stubGlobal("fetch", fetcher);
  vi.mocked(hashImage).mockResolvedValue({ phash: ["1234567890abcdef"], cropHashes: [], width: 10, height: 10 });
  const pending = scanOneDrive([folder], vi.fn());
  await vi.advanceTimersByTimeAsync(0);
  const initial = fetcher.mock.calls.length;
  await vi.advanceTimersByTimeAsync(58_000);
  expect(fetcher.mock.calls.length).toBe(initial);
  await vi.runAllTimersAsync();
  const items = await pending;
  expect(fetcher.mock.calls.length).toBe(initial + 1);
  expect(items).toHaveLength(2);
  expect(items.every((item) => item.phash[0] === "1234567890abcdef")).toBe(true);
});

it("retains exact-match data without hashing an unavailable video poster", async () => {
  vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => new Response("Video preview unavailable", { status: 422 })));
  const items = await scanOneDrive([folder], vi.fn());
  expect(items.map((item) => item.digest).sort()).toEqual(["a", "b"]);
  expect(items.every((item) => item.phash.length === 0)).toBe(true);
  expect(hashImage).not.toHaveBeenCalled();
});

it("stops fetching previews the moment the search is cancelled", async () => {
  const six: OdFolder = { id: "root", name: "OneDrive", path: "OneDrive", count: 6, total: 6, children: [], items:
    Array.from({ length: 6 }, (_, i) => ({ id: `f${i}`, name: i ? `clip (${i}).mp4` : "clip.mp4", kind: "video" as const, hash: `h${i}`, size: 100, width: 10, height: 10, modified: 0, downloadUrl: "" })) };
  const ac = new AbortController();
  const fetcher = vi.fn().mockImplementation(async () => { ac.abort(); return new Response("image"); });
  vi.stubGlobal("fetch", fetcher);
  vi.mocked(hashImage).mockResolvedValue({ phash: ["1234567890abcdef"], cropHashes: [], width: 10, height: 10 });
  const items = await scanOneDrive([six], vi.fn(), ac.signal);
  expect(fetcher.mock.calls.length).toBeLessThan(6);
  expect(items.length).toBeLessThan(6);
});