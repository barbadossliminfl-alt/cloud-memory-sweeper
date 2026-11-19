import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ReviewScreen } from "./ReviewScreen";
import type { DuplicateGroup, MediaItem } from "@/lib/dedupe/types";

afterEach(cleanup);
const file = (id: string, year: number): MediaItem => ({ id, name: `${id}.jpg`, path: id, kind: "image", size: 100, modified: Date.UTC(year, 10, 1), width: 100, height: 100, phash: [], digest: id, previewUrl: "" });
const group = (id: string, year: number): DuplicateGroup => ({ id, bestId: `${id}-best`, exact: true, items: [file(`${id}-best`, year), file(`${id}-copy`, year), file(`${id}-extra`, year)] });

it("keeps a chosen copy, requires confirmation, moves only current-year red files, and retains older-year review", async () => {
  const onConfirm = vi.fn(async (items: MediaItem[]) => items.map((item) => item.id));
  render(<ReviewScreen groups={[group("new", 2026), group("old", 2020)]} trashName="OneDrive Recycle Bin" onConfirm={onConfirm} onRestart={() => {}} />);
  fireEvent.click(screen.getByRole("button", { name: "Keep new-copy.jpg" }));
  fireEvent.click(screen.getByRole("button", { name: "Trash 1 red file on this page" }));
  expect(onConfirm).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(onConfirm).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Trash 1 red file on this page" }));
  fireEvent.click(screen.getByRole("button", { name: "Yes, move to Trash" }));
  await waitFor(() => expect(onConfirm).toHaveBeenCalledTimes(1));
  expect(onConfirm.mock.calls[0]?.[0].map((item) => item.id)).toEqual(["new-extra"]);
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  fireEvent.click(screen.getByRole("button", { name: "Older" }));
  fireEvent.click(screen.getByRole("button", { name: "Trash 2 red files on this page" }));
  fireEvent.click(screen.getByRole("button", { name: "Yes, move to Trash" }));
  await waitFor(() => expect(onConfirm).toHaveBeenCalledTimes(2));
  expect(onConfirm.mock.calls[1]?.[0].map((item) => item.id)).toEqual(["old-copy", "old-extra"]);
});

it("keeps failed files available for a retry", async () => {
  const onConfirm = vi.fn(async () => ["new-copy"]);
  render(<ReviewScreen groups={[group("new", 2026)]} trashName="OneDrive Recycle Bin" onConfirm={onConfirm} onRestart={() => {}} />);
  fireEvent.click(screen.getByRole("button", { name: "Trash 2 red files on this page" }));
  fireEvent.click(screen.getByRole("button", { name: "Yes, move to Trash" }));
  await screen.findByRole("alert");
  expect(screen.getByRole("button", { name: "Trash 1 red file on this page" })).toBeEnabled();
});

it("separates the review into just photos or just videos", () => {
  const video = (id: string): MediaItem => ({ ...file(id, 2026), name: `${id}.mp4`, kind: "video" });
  const clips: DuplicateGroup = { id: "clips", bestId: "clip-best", exact: true, items: [video("clip-best"), video("clip-copy")] };
  render(<ReviewScreen groups={[group("new", 2026), clips]} trashName="OneDrive Recycle Bin" onConfirm={vi.fn()} onRestart={() => {}} />);
  expect(screen.getByText("new-copy.jpg")).toBeInTheDocument();
  expect(screen.getByText("clip-copy.mp4")).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: /Videos/ }));
  expect(screen.queryByText("new-copy.jpg")).toBeNull();
  expect(screen.getByText("clip-copy.mp4")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Trash 1 red video on this page" })).toBeEnabled();

  fireEvent.click(screen.getByRole("button", { name: /Photos/ }));
  expect(screen.getByText("new-copy.jpg")).toBeInTheDocument();
  expect(screen.queryByText("clip-copy.mp4")).toBeNull();
  expect(screen.getByRole("button", { name: "Trash 2 red photos on this page" })).toBeEnabled();
});