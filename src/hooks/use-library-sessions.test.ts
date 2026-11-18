import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createLibraryWindowSession, initializeLibraryWindowOnce, useLibrarySessions, useLibraryWindowState } from "./use-library-sessions";
import type { OdFolder } from "@/lib/onedrive.functions";
import type { FolderNode } from "@/lib/dedupe/sources";

const onedrive: OdFolder = { id: "drive-root", name: "OneDrive", path: "OneDrive", children: [], items: [], count: 0, total: 39716 };
const icloud: FolderNode = { name: "iCloud", path: "iCloud", children: [], files: [], count: 0, total: 12, handle: {} as FileSystemDirectoryHandle };

describe("Populated account sessions", () => {
  beforeEach(() => {
    Reflect.deleteProperty(window, Symbol.for("cloud-breeze.library-window-session"));
  });
  it("opens OneDrive, opens iCloud, and returns to either without rescanning", async () => {
    const { result } = renderHook(useLibrarySessions);
    const loadOneDrive = vi.fn(async () => onedrive);
    const loadICloud = vi.fn(async () => icloud);
    await act(async () => {
      expect(await result.current.open("onedrive", loadOneDrive)).toBe(onedrive);
      expect(await result.current.open("icloud", loadICloud)).toBe(icloud);
      expect(await result.current.open("onedrive", loadOneDrive)).toBe(onedrive);
      expect(await result.current.open("icloud", loadICloud)).toBe(icloud);
    });
    expect(loadOneDrive).toHaveBeenCalledTimes(1);
    expect(loadICloud).toHaveBeenCalledTimes(1);
    expect(result.current.get("onedrive")?.total).toBe(39716);
    expect(result.current.get("icloud")?.total).toBe(12);
  });

  it("shares an in-progress account load instead of starting another full scan", async () => {
    const { result } = renderHook(useLibrarySessions);
    const load = vi.fn(async () => onedrive);
    const first = result.current.open("onedrive", load);
    const second = result.current.open("onedrive", load);
    expect(second).toBe(first);
    await first;
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("logout clears only that account and ignores a load that finishes afterward", async () => {
    const { result } = renderHook(useLibrarySessions);
    result.current.set("icloud", icloud);
    const pending = result.current.open("onedrive", async () => onedrive);
    result.current.clear("onedrive");
    await pending;
    expect(result.current.get("onedrive")).toBeUndefined();
    expect(result.current.get("icloud")).toBe(icloud);
  });

  it("a React remount in the same window retains the populated account", async () => {
    const first = renderHook(useLibrarySessions);
    first.result.current.set("onedrive", onedrive);
    first.unmount();
    const second = renderHook(useLibrarySessions);
    const load = vi.fn(async () => onedrive);
    expect(await second.result.current.open("onedrive", load)).toBe(onedrive);
    expect(load).not.toHaveBeenCalled();
    second.unmount();
  });

  it("a new app window starts without previously populated accounts", () => {
    const first = renderHook(useLibrarySessions);
    first.result.current.set("onedrive", onedrive);
    first.unmount();
    Reflect.set(window, Symbol.for("cloud-breeze.library-window-session"), createLibraryWindowSession());
    const second = renderHook(useLibrarySessions);
    expect(second.result.current.get("onedrive")).toBeUndefined();
  });

  it("keeps the active folders screen across remounts until manually returning home", () => {
    const first = renderHook(() => useLibraryWindowState("step", "connect"));
    act(() => first.result.current[1]("folders"));
    first.unmount();
    const second = renderHook(() => useLibraryWindowState("step", "connect"));
    expect(second.result.current[0]).toBe("folders");
    act(() => second.result.current[1]("connect"));
    expect(second.result.current[0]).toBe("connect");
  });

  it("shares an unfinished load across remounts", async () => {
    let finish: ((value: OdFolder) => void) | undefined;
    const load = vi.fn(() => new Promise<OdFolder>((resolve) => { finish = resolve; }));
    const first = renderHook(useLibrarySessions);
    const pending = first.result.current.open("onedrive", load);
    await Promise.resolve();
    first.unmount();
    const second = renderHook(useLibrarySessions);
    expect(second.result.current.open("onedrive", load)).toBe(pending);
    finish?.(onedrive);
    await pending;
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("waits for one startup cleanup across remounts instead of signing out twice", async () => {
    let finish: (() => void) | undefined;
    const cleanup = vi.fn(() => new Promise<void>((resolve) => { finish = resolve; }));
    const first = initializeLibraryWindowOnce(cleanup);
    const second = initializeLibraryWindowOnce(cleanup);
    expect(second).toBe(first);
    await Promise.resolve();
    finish?.();
    await second;
    await initializeLibraryWindowOnce(cleanup);
    expect(cleanup).toHaveBeenCalledTimes(1);
  });

  it("retries failed loads rather than caching the failure", async () => {
    const { result } = renderHook(useLibrarySessions);
    await expect(result.current.open("onedrive", async () => { throw new Error("Offline"); })).rejects.toThrow("Offline");
    expect(await result.current.open("onedrive", async () => onedrive)).toBe(onedrive);
  });
});