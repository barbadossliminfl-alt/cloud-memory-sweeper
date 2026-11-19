import { fireEvent, render, screen, waitFor, cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MediaBrowser } from "./MediaBrowser";

vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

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