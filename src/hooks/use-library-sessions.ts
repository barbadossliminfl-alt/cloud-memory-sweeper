import { useCallback, useRef, useSyncExternalStore, type SetStateAction } from "react";
import type { OdFolder } from "@/lib/onedrive.functions";
import type { FolderNode } from "@/lib/dedupe/sources";

type Libraries = { onedrive: OdFolder; icloud: FolderNode };
type Source = keyof Libraries;

export function createLibraryWindowSession() {
  return {
    entries: new Map<Source, { value?: Libraries[Source]; pending?: Promise<Libraries[Source]> }>(),
    state: new Map<string, unknown>(),
    listeners: new Set<() => void>(),
    startup: undefined as Promise<void> | undefined,
  };
}

const sessionKey = Symbol.for("cloud-breeze.library-window-session");
function windowSession() {
  const host = window as unknown as Record<symbol, ReturnType<typeof createLibraryWindowSession> | undefined>;
  let session = host[sessionKey];
  if (!session) {
    session = createLibraryWindowSession();
    host[sessionKey] = session;
  }
  return session;
}

/** Survives React remounts, but never writes private library data to disk. */
export function useLibraryWindowState<T>(key: string, initial: T) {
  const fallback = useRef(initial).current;
  const subscribe = useCallback((listener: () => void) => {
    const session = windowSession();
    session.listeners.add(listener);
    return () => { session.listeners.delete(listener); };
  }, []);
  const snapshot = useCallback(() => {
    const session = windowSession();
    return session.state.has(key) ? session.state.get(key) as T : fallback;
  }, [key, fallback]);
  const value = useSyncExternalStore(subscribe, snapshot, () => fallback);
  const set = useCallback((update: SetStateAction<T>) => {
    const session = windowSession();
    const previous = session.state.has(key) ? session.state.get(key) as T : fallback;
    session.state.set(key, typeof update === "function" ? (update as (prev: T) => T)(previous) : update);
    session.listeners.forEach((listener) => listener());
  }, [key, fallback]);
  return [value, set] as const;
}

/** Startup security cleanup must finish once, not race a second mount/login. */
export function initializeLibraryWindowOnce(start: () => Promise<void>) {
  const session = windowSession();
  session.startup ??= Promise.resolve().then(start);
  return session.startup;
}

/** Window-local libraries; never persist account data or folder handles to disk. */
export function useLibrarySessions() {

  const get = useCallback(<K extends Source>(source: K): Libraries[K] | undefined => {
    return windowSession().entries.get(source)?.value as Libraries[K] | undefined;
  }, []);

  const set = useCallback(<K extends Source>(source: K, value: Libraries[K]) => {
    windowSession().entries.set(source, { value });
  }, []);

  const clear = useCallback((source: Source) => {
    windowSession().entries.delete(source);
  }, []);

  const open = useCallback(<K extends Source>(source: K, load: () => Promise<Libraries[K]>): Promise<Libraries[K]> => {
    const entries = windowSession().entries;
    const previous = entries.get(source);
    if (previous?.value) return Promise.resolve(previous.value as Libraries[K]);
    if (previous?.pending) return previous.pending as Promise<Libraries[K]>;

    const entry: { value?: Libraries[Source]; pending?: Promise<Libraries[Source]> } = {};
    entries.set(source, entry);
    const pending = Promise.resolve().then(load).then((value) => {
      // A logout during loading must not restore that account's cache.
      if (entries.get(source) === entry) {
        entry.value = value;
        delete entry.pending;
      }
      return value;
    }, (error: unknown) => {
      if (entries.get(source) === entry) entries.delete(source);
      throw error;
    });
    entry.pending = pending;
    return pending;
  }, []);

  return { get, set, clear, open };
}