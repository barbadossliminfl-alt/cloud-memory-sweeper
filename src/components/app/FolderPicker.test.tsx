import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { FolderPicker } from "./FolderPicker";
afterEach(cleanup);
it("Entire library populates all nested media without starting duplicate search", async () => {
  const root = { name: "OneDrive", path: "OneDrive", count: 0, total: 1, children: [{ name: "Pictures", path: "OneDrive/Pictures", count: 1, total: 1, children: [] }] };
  const scan = vi.fn();
  const browse = vi.fn(async (folder) => folder.path === "OneDrive/Pictures" ? [{ id: "photo", name: "photo.jpg", kind: "image" as const, thumb: "photo.jpg", full: "photo.jpg" }] : []);
  render(<FolderPicker root={root} sourceName="OneDrive" onScan={scan} onBack={() => {}} browse={browse} />);
  fireEvent.click(screen.getByRole("button", { name: /Entire library/ }));
  await screen.findByRole("button", { name: "Open photo.jpg" });
  expect(browse).toHaveBeenCalledTimes(2);
  expect(scan).not.toHaveBeenCalled();
});
it("loads the whole library in one batch and reuses it when reopened", async () => {
  const root = { name: "OneDrive", path: "OneDrive", count: 0, total: 1, children: [{ name: "Pictures", path: "OneDrive/Pictures", count: 1, total: 1, children: [] }] };
  const browse = vi.fn(async () => []);
  const browseLibrary = vi.fn(async () => [{ id: "photo", name: "photo.jpg", kind: "image" as const, thumb: "photo.jpg", full: "photo.jpg" }]);
  render(<FolderPicker root={root} sourceName="OneDrive" onScan={vi.fn()} onBack={() => {}} browse={browse} browseLibrary={browseLibrary} />);
  fireEvent.click(screen.getByRole("button", { name: /Entire library/ }));
  await screen.findByRole("button", { name: "Open photo.jpg" });
  fireEvent.click(screen.getByRole("button", { name: "Back to folders" }));
  fireEvent.click(screen.getByRole("button", { name: /Entire library/ }));
  await screen.findByRole("button", { name: "Open photo.jpg" });
  expect(browseLibrary).toHaveBeenCalledExactlyOnceWith(root, [root, root.children[0]]);
  expect(browse).not.toHaveBeenCalled();
});