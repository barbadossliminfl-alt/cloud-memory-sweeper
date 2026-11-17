import { useCallback, useRef } from "react";
import type { OdFolder } from "@/lib/onedrive.functions";
import type { FolderNode } from "@/lib/dedupe/sources";

type Libraries = { onedrive: OdFolder; icloud: FolderNode };
type Source = keyof Libraries;

/** Window-local libraries; never persist account data or folder handles to disk. */
export function useLibrarySessions() {
  const entries = useRef(new Map<Source, { value?: Libraries[Source]; pending?: Promise<Libraries[Source]> }>());

  const get = useCallback(<K extends Source>(source: K): Libraries[K] | undefined => {
    return entries.current.get(source)?.value as Libraries[K] | undefined;
  }, []);

  const set = useCallback(<K extends Source>(source: K, value: Libraries[K]) => {
    entries.current.set(source, { value });
  }, []);

  const clear = useCallback((source: Source) => {
    entries.current.delete(source);
  }, []);

  const open = useCallback(<K extends Source>(source: K, load: () => Promise<Libraries[K]>): Promise<Libraries[K]> => {
    const previous = entries.current.get(source);
    if (previous?.value) return Promise.resolve(previous.value as Libraries[K]);
    if (previous?.pending) return previous.pending as Promise<Libraries[K]>;

    const entry: { value?: Libraries[Source]; pending?: Promise<Libraries[Source]> } = {};
    entries.current.set(source, entry);
    const pending = Promise.resolve().then(load).then((value) => {
      // A logout during loading must not restore that account's cache.
      if (entries.current.get(source) === entry) {
        entry.value = value;
        delete entry.pending;
      }
      return value;
    }, (error: unknown) => {
      if (entries.current.get(source) === entry) entries.current.delete(source);
      throw error;
    });
    entry.pending = pending;
    return pending;
  }, []);

  return { get, set, clear, open };
}