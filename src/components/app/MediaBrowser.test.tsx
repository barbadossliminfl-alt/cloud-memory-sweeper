import { fireEvent, render, screen, waitFor, cleanup, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MediaBrowser } from "./MediaBrowser";

vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("File management photo navigation and renaming", () => {
  it("opens numbered folder photos in numerical sequence without reloading", async () => {
    const load = vi.fn(async () => ["10.jpg", "2.jpg", "1.jpg"].map((name, index) => ({ id: name, name, kind: "image" as const, thumb: name, full: name, createdAt: index + 1 })));
    render(<MediaBrowser title="Numbered photos" onBack={() => {}} load={load} />);
    fireEvent.click(await screen.findByRole("button", { name: "Open 1.jpg" }));
    expect(screen.getByRole("button", { name: "Previous photo" }).hasAttribute("disabled")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Next photo" }));
    expect(screen.getByRole("dialog").getAttribute("aria-label")).toBe("2.jpg");
    fireEvent.click(screen.getByRole("button", { name: "Next photo" }));
    expect(screen.getByRole("dialog").getAttribute("aria-label")).toBe("10.jpg");
    expect(load).toHaveBeenCalledTimes(1);
  });
  const files = [
    { id: "first", name: "first.jpg", kind: "image" as const, thumb: "first.jpg", full: "first-full.jpg", createdAt: Date.parse("2026-11-02") },
    { id: "clip", name: "clip.mp4", kind: "video" as const, thumb: "clip.jpg", full: "clip.mp4", createdAt: Date.parse("2026-11-01") },
    { id: "second", name: "second.jpg", kind: "image" as const, thumb: "second.jpg", full: "second-full.jpg", createdAt: Date.parse("2026-10-02") },
  ];
  const actions = (onRename: (id: string, name: string) => Promise<void>) => ({
    onRename, clipboard: null, trashName: "OneDrive Recycle Bin", onCut: vi.fn(), onCopy: vi.fn(), onClearClipboard: vi.fn(), onPaste: vi.fn(async () => {}), onDelete: vi.fn(async () => {}), onNewFolder: vi.fn(async () => {}),
  });
  it("moves between photos across months, skips videos, and stops at both ends", async () => {
    render(<MediaBrowser library title="Entire library" onBack={() => {}} load={async () => files} />);
    fireEvent.click(await screen.findByRole("button", { name: "Open first.jpg" }));
    expect(screen.getByRole("button", { name: "Previous photo" }).hasAttribute("disabled")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Next photo" }));
    expect(screen.getByRole("dialog").querySelector("img")?.getAttribute("src")).toBe("second-full.jpg");
    expect(screen.getByRole("button", { name: "Next photo" }).hasAttribute("disabled")).toBe(true);
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(screen.getByRole("dialog").querySelector("img")?.getAttribute("src")).toBe("first-full.jpg");
  });
  it("renames from a thumbnail name and from an open photo, with the updated name searchable", async () => {
    const rename = vi.fn(async () => {});
    render(<MediaBrowser title="Photos" onBack={() => {}} load={async () => files} actions={actions(rename)} />);
    fireEvent.click(await screen.findByRole("button", { name: "Rename first.jpg" }));
    fireEvent.change(screen.getByRole("textbox", { name: "File name" }), { target: { value: "vacation.jpg" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(rename).toHaveBeenCalledWith("first", "vacation.jpg"));
    fireEvent.click(await screen.findByRole("button", { name: "Open vacation.jpg" }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "vacation.jpg" })).getByRole("button", { name: "Rename vacation.jpg" }));
    fireEvent.change(screen.getByRole("textbox", { name: "File name" }), { target: { value: "beach.jpg" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.getByRole("dialog", { name: "beach.jpg" })).toBeDefined());
    expect(rename).toHaveBeenLastCalledWith("first", "beach.jpg");
    fireEvent.click(within(screen.getByRole("dialog", { name: "beach.jpg" })).getByRole("button", { name: "Close" }));
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "beach" } });
    await waitFor(() => expect(screen.queryByRole("button", { name: "Open second.jpg" })).toBeNull());
    expect(screen.getByRole("button", { name: "Open beach.jpg" })).toBeDefined();
  });
  it("keeps the original name and allows retry when OneDrive rejects a rename", async () => {
    const rename = vi.fn().mockRejectedValueOnce(new Error("Name already exists")).mockResolvedValueOnce(undefined);
    render(<MediaBrowser title="Photos" onBack={() => {}} load={async () => files} actions={actions(rename)} />);
    fireEvent.click(await screen.findByRole("button", { name: "Rename first.jpg" }));
    fireEvent.change(screen.getByRole("textbox", { name: "File name" }), { target: { value: "new.jpg" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByRole("alert");
    expect(screen.getByRole("button", { name: "Open first.jpg", hidden: true })).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByRole("button", { name: "Open new.jpg" });
    expect(rename).toHaveBeenCalledTimes(2);
  });
});

describe("Sorting from the file manager edit card", () => {
  const files = [
    { id: "a", name: "apple.jpg", kind: "image" as const, thumb: "a.jpg", full: "a.jpg", createdAt: Date.parse("2026-11-01") },
    { id: "z", name: "zebra.jpg", kind: "image" as const, thumb: "z.jpg", full: "z.jpg", createdAt: Date.parse("2026-11-03") },
    { id: "m", name: "mango.jpg", kind: "image" as const, thumb: "m.jpg", full: "m.jpg", createdAt: Date.parse("2026-11-05") },
  ];
  const actions = () => ({
    onRename: vi.fn(async () => {}), clipboard: null, trashName: "OneDrive Recycle Bin", onCut: vi.fn(), onCopy: vi.fn(), onClearClipboard: vi.fn(), onPaste: vi.fn(async () => {}), onDelete: vi.fn(async () => {}), onNewFolder: vi.fn(async () => {}),
  });
  const shown = () => screen.getAllByRole("button", { name: /^Open / }).map((tile) => tile.getAttribute("aria-label"));
  const sortTo = async (option: RegExp) => {
    fireEvent.keyDown(screen.getByRole("button", { name: /Sort files, currently/ }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitemradio", { name: option }));
  };

  it("reorders files by name and by date when a sort choice is picked", async () => {
    render(<MediaBrowser title="Photos" onBack={() => {}} load={async () => files} actions={actions()} />);
    await screen.findByRole("button", { name: "Open apple.jpg" });
    expect(shown()).toEqual(["Open mango.jpg", "Open zebra.jpg", "Open apple.jpg"]);
    await sortTo(/File name.*A to Z/);
    await waitFor(() => expect(shown()).toEqual(["Open apple.jpg", "Open mango.jpg", "Open zebra.jpg"]));
    expect(screen.getByRole("button", { name: /Sort files, currently Name A/ })).toBeDefined();
    await sortTo(/Date.*Oldest first/);
    await waitFor(() => expect(shown()).toEqual(["Open apple.jpg", "Open zebra.jpg", "Open mango.jpg"]));
  });

  it("keeps month pages newest first while ordering files inside the month by name", async () => {
    render(<MediaBrowser library title="Entire library" onBack={() => {}} load={async () => [
      ...files,
      { id: "o", name: "oldie.jpg", kind: "image" as const, thumb: "o.jpg", full: "o.jpg", createdAt: Date.parse("2026-10-03") },
    ]} actions={actions()} />);
    await screen.findByRole("button", { name: "Open apple.jpg" });
    await sortTo(/File name.*A to Z/);
    await waitFor(() => expect(shown()).toEqual(["Open apple.jpg", "Open mango.jpg", "Open zebra.jpg"]));
    expect(screen.getByRole("heading", { level: 3 }).textContent).toContain("November");
  });
});

describe("Video browsing", () => {
  it("still opens the original video after its thumbnail fails", async () => {
    render(<MediaBrowser title="Videos" onBack={() => {}} load={async () => [
      { id: "video", name: "unavailable.mp4", kind: "video", thumb: "failed.jpg", full: "original.mp4" },
    ]} />);
    const tile = await screen.findByRole("button", { name: "Open unavailable.mp4" });
    fireEvent.error(screen.getByRole("img", { name: "unavailable.mp4" }));
    fireEvent.click(tile);
    const video = screen.getByRole("dialog").querySelector("video");
    expect(video?.getAttribute("src")).toBe("original.mp4");
    expect(screen.getByRole("button", { name: "Play" })).toBeDefined();
  });
  it("filters music and opens audio with play, stop, and seeking", async () => {
    render(<MediaBrowser library title="Entire library" onBack={() => {}} load={async () => [
      { id: "song", name: "song.mp3", kind: "audio", thumb: "", full: "song.mp3", createdAt: Date.parse("2026-11-01") },
      { id: "photo", name: "photo.jpg", kind: "image", thumb: "photo.jpg", full: "photo.jpg" },
    ]} />);
    await screen.findByRole("button", { name: "Open song.mp3" });
    fireEvent.click(screen.getByRole("button", { name: "Music" }));
    expect(screen.queryByRole("button", { name: "Open photo.jpg" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Open song.mp3" }));
    const audio = screen.getByRole("dialog").querySelector("audio");
    if (!audio) throw new Error("Missing audio player");
    const play = vi.spyOn(audio, "play").mockImplementation(async () => { fireEvent.play(audio); });
    const pause = vi.spyOn(audio, "pause").mockImplementation(() => { fireEvent.pause(audio); });
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    expect(play).toHaveBeenCalledTimes(1);
    Object.defineProperty(audio, "duration", { configurable: true, value: 180 });
    fireEvent.loadedMetadata(audio);
    fireEvent.keyDown(screen.getByRole("slider", { name: "Progress" }), { key: "End" });
    expect(audio.currentTime).toBe(180);
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    expect(pause).toHaveBeenCalledTimes(1);
    expect(audio.currentTime).toBe(0);
  });
  it("opens the player outside the animated gallery when its play overlay is clicked", async () => {
    const { container } = render(<MediaBrowser title="Videos" onBack={() => {}} load={async () => [
      { id: "video", name: "clip.mp4", kind: "video", thumb: "poster.jpg", full: "clip.mp4" },
    ]} />);
    const thumbnail = await screen.findByRole("button", { name: "Open clip.mp4" });
    const overlay = thumbnail.querySelector("span");
    if (!overlay) throw new Error("Missing video overlay");
    fireEvent.click(overlay);
    const dialog = screen.getByRole("dialog", { name: "clip.mp4" });
    expect(container.contains(dialog)).toBe(false);
    expect(document.body.contains(dialog)).toBe(true);

    const video = dialog.querySelector("video");
    if (!video) throw new Error("Missing player");
    const play = vi.spyOn(video, "play").mockImplementation(async () => { fireEvent.play(video); });
    const pause = vi.spyOn(video, "pause").mockImplementation(() => { fireEvent.pause(video); });
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    await waitFor(() => expect(play).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("button", { name: "Pause" })).toBeDefined();

    Object.defineProperty(video, "duration", { configurable: true, value: 60 });
    fireEvent.loadedMetadata(video);
    fireEvent.keyDown(screen.getByRole("slider", { name: "Progress" }), { key: "End" });
    expect(video.currentTime).toBe(60);
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    expect(pause).toHaveBeenCalledTimes(1);
    expect(video.currentTime).toBe(0);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(thumbnail);
    expect(screen.getByRole("dialog", { name: "clip.mp4" })).toBeDefined();
  });
});