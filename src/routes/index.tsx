import { createFileRoute, Link } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, Settings, Minus, Square, X } from "lucide-react";
import cloudBreezeLogo from "@/assets/cloud-breeze-logo.png.asset.json";
import { Button } from "@/components/ui/button";
import { ConnectScreen, type SourceId } from "@/components/app/ConnectScreen";
import { FolderPicker } from "@/components/app/FolderPicker";
import { ScanScreen } from "@/components/app/ScanScreen";
import { ReviewScreen } from "@/components/app/ReviewScreen";
import { fmtBytes } from "@/components/app/format";
import { SettingsPanel } from "@/components/app/SettingsPanel";
import { TwoFactorGate } from "@/components/app/TwoFactor";
import { groupDuplicates } from "@/lib/dedupe/engine";
import { buildDemoLibrary, scanFolders, type FolderNode } from "@/lib/dedupe/sources";
import type { DuplicateGroup, MediaItem } from "@/lib/dedupe/types";
import type { TreeNode } from "@/lib/dedupe/sources";
import type { OdFolder } from "@/lib/onedrive.functions";
import { scanOneDrive, loadOneDriveTree } from "@/lib/dedupe/onedrive-source";
import { removeFromTree, addFolderToTree, removeFolderFromTree, placeItemsInTree, moveFolderInTree } from "@/lib/dedupe/onedrive-tree";
import { encryptFolderFiles, loadEncryptedFolder } from "@/lib/vault-client";
import { createPrivateFolder, listPrivateFolders, listEncryptedFolders, unlockPrivateFolder, resetPrivateFolderPin, resetPrivateFolderPinWithKey, createOneDriveFolder, moveOneDriveItems, copyOneDriveItems, trashOneDriveItems, renameOneDriveItems, restoreOneDriveItems } from "@/lib/onedrive.functions";
import { updateItemsInTree } from "@/lib/dedupe/onedrive-tree";
import type { SmartToolActions } from "@/components/app/SmartTools";
import { placedItems } from "@/lib/smart-tools";
import { recordTrashed, clearVault } from "@/lib/trash-vault";
import type { TreeFileOps } from "@/components/app/FolderPicker";
import { saveOdTree, loadOdTree, clearLibraryCache } from "@/lib/library-cache";
import { useLibrarySessions, useLibraryWindowState, initializeLibraryWindowOnce } from "@/hooks/use-library-sessions";
import { oneDriveStatus, disconnectOneDrive } from "@/lib/onedrive-auth.functions";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable/index";
import { isAuthError } from "@/lib/auth-errors";
import demo1 from "@/assets/demo-1.jpg";
import demo2 from "@/assets/demo-2.jpg";
import demo3 from "@/assets/demo-3.jpg";
import demo4 from "@/assets/demo-4.jpg";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Cloud Breeze — Media management & duplicate review" },
      { name: "description", content: "Scan your cloud photo library, group duplicate and look-alike photos and videos, keep the best and clean up safely." },
      { property: "og:title", content: "Cloud Breeze — Year-by-year duplicate review" },
      { property: "og:description", content: "Find duplicates, keep the best shot, and free up cloud storage in minutes." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

type Step = "connect" | "folders" | "scanning" | "review" | "done";

const connectOneDriveWithPopup = createClientOnlyFn(async () => {
  const { connectOneDriveWithPopup: connect } = await import("@/lib/onedrive-connect.client");
  return connect();
});

const finishPendingOneDrive = createClientOnlyFn(async () => {
  const { finishPendingOneDriveConnect } = await import("@/lib/onedrive-connect.client");
  return finishPendingOneDriveConnect();
});

function Index() {
  const [step, setStep] = useLibraryWindowState<Step>("step", "connect");
  const [settingsOpen, setSettingsOpen] = useState(false);
  // The app account email, kept in step with the sign-in session (Lovable or Microsoft).
  const [account, setAccount] = useState<string | null>(null);
  const [connected, setConnected] = useLibraryWindowState<SourceId[]>("connected", []);
  const [root, setRoot] = useLibraryWindowState<TreeNode | null>("root", null);
  const [source, setSource] = useLibraryWindowState<SourceId>("source", "onedrive");
  const [progress, setProgress] = useLibraryWindowState("progress", { done: 0, total: 0, current: "" });
  const [groups, setGroups] = useLibraryWindowState<DuplicateGroup[]>("groups", []);
  const [trashName, setTrashName] = useLibraryWindowState("trashName", "the Recycle Bin");
  const [result, setResult] = useState({ count: 0, bytes: 0, failed: 0 });
  // A running duplicate search can be cancelled; opening a library is one continuous read and cannot.
  const scanAbort = useRef<AbortController | null>(null);
  const [scanRunning, setScanRunning] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  // null = unknown yet; tracks whether this person has granted OneDrive access.
  const [od, setOd] = useLibraryWindowState<{ signedIn: boolean; connected: boolean; email?: string | undefined } | null>("od", null);
  const [needAllow, setNeedAllow] = useLibraryWindowState("needAllow", false);
  // Each service retains its own populated library while other services are opened.
  const libraries = useLibrarySessions();
  // Window-style controls: minimize collapses the app to a bar; enlarge toggles full screen.
  const [minimized, setMinimized] = useState(false);
  const [full, setFull] = useState(false);

  useEffect(() => {
    const onFs = () => setFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(({ data }) => { if (active) setAccount(data.session?.user.email ?? null); });
    const sub = supabase.auth.onAuthStateChange((_event, session) => { if (active) setAccount(session?.user.email ?? null); });
    return () => { active = false; sub.data.subscription.unsubscribe(); };
  }, []);

  const closeWindow = () => {
    window.close();
    // Browsers only close windows the app itself opened; otherwise guide the user.
    setTimeout(() => toast("You can close this tab now.", { description: "Your browser doesn't let apps close windows they didn't open." }), 300);
  };

  const showOdTree = (t: OdFolder) => {
    setRoot(t);
    setSource("onedrive");
    setTrashName("the OneDrive Recycle Bin");
    setStep("folders");
    sessionStorage.setItem("cb-od-open", "1");
  };

  // A dead or revoked sign-in is cleared locally so the next click starts a clean Microsoft sign-in
  // instead of looping on "Couldn't open OneDrive" / failing popups.
  const resetDeadSession = async () => {
    try { await supabase.auth.signOut({ scope: "local" }); } catch { /* already gone */ }
    setOd({ signedIn: false, connected: false });
    setNeedAllow(false);
    sessionStorage.removeItem("od-continue");
  };

  const refreshOd = async (): Promise<{ signedIn: boolean; connected: boolean; email?: string | undefined } | null> => {
    const { data } = await supabase.auth.getSession();
    if (!data.session) { setOd({ signedIn: false, connected: false }); return { signedIn: false, connected: false }; }
    try {
      const st = await oneDriveStatus();
      const next = { signedIn: true, connected: st.connected, email: "email" in st ? st.email : undefined };
      setOd(next);
      if (st.connected) setConnected((c) => [...new Set([...c, "onedrive" as SourceId])]);
      return next;
    } catch (e) {
      if (isAuthError(e)) {
        // Try once to renew the session before treating the sign-in as dead.
        const { data: renewed, error } = await supabase.auth.refreshSession();
        if (!error && renewed.session) {
          try {
            const st = await oneDriveStatus();
            const next = { signedIn: true, connected: st.connected, email: "email" in st ? st.email : undefined };
            setOd(next);
            return next;
          } catch { /* fall through */ }
        }
        await resetDeadSession();
        return { signedIn: false, connected: false };
      }
      const next = { signedIn: true, connected: false };
      setOd(next);
      return next;
    }
  };

  useEffect(() => {
    // Closing the app ends the session: a fresh launch (no per-window marker) signs out of the cloud account.
    // OneDrive stays signed in across launches; only the manual logout in settings signs out.
    const start = initializeLibraryWindowOnce(async () => {});
    let active = true;
    start.then(refreshOd).then(async (st) => {
      if (!active) return;
      // OneDrive permission finished in a tab/window that lost its link to the app: complete it now.
      if (st?.signedIn && !st.connected) {
        try {
          if (await finishPendingOneDrive()) {
            st = await refreshOd();
            if (!active) return;
            if (st?.connected) { toast.success("Signed in to OneDrive."); void openOneDrive(); return; }
          }
        } catch (e) { toast.error((e as Error).message || "Microsoft sign-in failed."); }
      }
      // Page reload in the same tab: restore the already-read OneDrive library instead of re-reading it.
      if (st?.connected && sessionStorage.getItem("cb-od-open") && !libraries.get("onedrive")) {
        const { data } = await supabase.auth.getSession();
        const uid = data.session?.user.id;
        const tree = uid ? await loadOdTree(uid) : undefined;
        if (!active) return;
        if (tree) { libraries.set("onedrive", tree); setConnected((c) => [...new Set([...c, "onedrive" as SourceId])]); showOdTree(tree); return; }
      }
      // Returning from a full-page Microsoft sign-in (published app).
      if (sessionStorage.getItem("od-continue")) {
        sessionStorage.removeItem("od-continue");
        if (st?.connected) void openOneDrive();
        else if (st?.signedIn) setNeedAllow(true);
        else toast.error("Microsoft sign-in didn't finish. Tap OneDrive to try again.");
      }
    });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openOneDrive = async () => {
    const cached = libraries.get("onedrive");
    if (cached) { showOdTree(cached); return; }
    const uid0 = (await supabase.auth.getSession()).data.session?.user.id;
    const saved = uid0 ? await loadOdTree(uid0) : undefined;
    if (saved) { libraries.set("onedrive", saved); setConnected((c) => [...new Set([...c, "onedrive" as SourceId])]); showOdTree(saved); return; }
    setStep("scanning");
    setProgress({ done: 0, total: 0, current: "Opening your OneDrive…" });
    try {
      const r = await libraries.open("onedrive", () => loadOneDriveTree((n) =>
        setProgress({ done: n, total: 0, current: `Found ${n.toLocaleString()} photos & videos so far…` })));
      setConnected((c) => [...new Set([...c, "onedrive" as SourceId])]);
      showOdTree(r);
      const uid = (await supabase.auth.getSession()).data.session?.user.id;
      if (uid) void saveOdTree(uid, r);
    } catch (e) {
      if (String(e).includes("ONEDRIVE_NOT_CONNECTED")) { setOd((o) => o && { ...o, connected: false }); setNeedAllow(true); }
      else if (isAuthError(e)) { await resetDeadSession(); toast.error("Your sign-in expired. Tap OneDrive to sign in again."); }
      else toast.error("Couldn't open OneDrive. Please try again.");
      setStep("connect");
    }
  };

  const allowOneDrive = async () => {
    setNeedAllow(false);
    try {
      await connectOneDriveWithPopup();
      await refreshOd();
      toast.success("Signed in to OneDrive.");
      await openOneDrive();
    } catch (e) {
      if (isAuthError(e)) { await resetDeadSession(); toast.error("Your sign-in expired. Tap OneDrive to sign in again."); return; }
      if ((e as Error).message === "closed") toast("OneDrive permission wasn't finished. Tap OneDrive to try again.");
      else toast.error((e as Error).message || "Microsoft sign-in failed.");
    }
  };

  const signingIn = useRef(false);
  const signInMicrosoft = async () => {
    if (signingIn.current) return; // a second click must not start a parallel sign-in
    signingIn.current = true;
    sessionStorage.setItem("od-continue", "1");
    try {
      const result = await lovable.auth.signInWithOAuth("microsoft", {
        redirect_uri: window.location.origin,
        extraParams: { prompt: "select_account" },
      });
      if (result.error) { sessionStorage.removeItem("od-continue"); toast.error("Microsoft sign-in was cancelled."); return; }
      if (result.redirected) return;
      sessionStorage.removeItem("od-continue");
      const st = await refreshOd();
      if (st?.connected) await openOneDrive();
      else if (st?.signedIn) setNeedAllow(true);
      else toast.error("Microsoft sign-in didn't finish. Please try again.");
    } catch (e) {
      sessionStorage.removeItem("od-continue");
      toast.error((e as Error).message || "Microsoft sign-in failed. Please try again.");
    } finally {
      signingIn.current = false;
    }
  };

  const signInLovable = async () => {
    try {
      const result = await lovable.auth.signInWithOAuth("lovable", { redirect_uri: window.location.origin });
      if (result.error) { toast.error("Lovable sign-in was cancelled."); return; }
      if (result.redirected) return;
      await refreshOd();
      toast.success("Signed in with Lovable.");
    } catch (e) {
      toast.error((e as Error).message || "Lovable sign-in failed.");
    }
  };

  const onProgress = (done: number, total: number, current: string) =>
    setProgress((p) => ({ done, total, current: current || p.current }));

  const finish = async (items: MediaItem[]) => {
    setProgress((p) => ({ ...p, current: "Grouping duplicates…" }));
    await new Promise((r) => setTimeout(r, 30));
    setGroups(groupDuplicates(items));
    setStep("review");
  };

  const pick = async (_id: SourceId) => {
    {
      const cached = libraries.get("onedrive");
      if (cached && od?.signedIn) { showOdTree(cached); return; }
      await initializeLibraryWindowOnce(async () => {});
      // Use the real sign-in state, not a possibly stale or not-yet-loaded one.
      const st = await refreshOd();
      if (!st?.signedIn) { await signInMicrosoft(); return; }
      if (!st.connected) { setNeedAllow(true); return; }
      await openOneDrive();
      return;
    }
  };

  // Cancelling stops the search immediately and returns to wherever it was started from.
  const cancelledScan = () => {
    setScanRunning(false);
    setCancelling(false);
    toast("Duplicate search cancelled.", { description: "Nothing was deleted." });
    setStep(root ? "folders" : "connect");
  };
  const cancelScan = () => { scanAbort.current?.abort(); setCancelling(true); };

  const runScan = async (folders: TreeNode[]) => {
    const ac = new AbortController();
    scanAbort.current = ac;
    setScanRunning(true);
    setCancelling(false);
    setStep("scanning");
    setProgress({ done: 0, total: 0, current: "" });
    try {
      const items = source === "onedrive"
        ? await scanOneDrive(folders as OdFolder[], onProgress, ac.signal)
        : await scanFolders(folders as FolderNode[], onProgress, ac.signal);
      if (ac.signal.aborted) return cancelledScan();
      await finish(items);
      if (ac.signal.aborted) return cancelledScan();
    } catch {
      if (ac.signal.aborted) return cancelledScan();
      toast.error("Couldn't finish the duplicate search. Please try again.");
      setStep("folders");
    } finally {
      if (scanAbort.current === ac) scanAbort.current = null;
      setScanRunning(false);
    }
  };

  const browse = useCallback(async (n: TreeNode, folders?: TreeNode[]) => {
    const nodes = folders ?? [n];
    if (source === "onedrive") {
      const t = encodeURIComponent((await supabase.auth.getSession()).data.session?.access_token ?? "");
      return nodes.flatMap((folder) => [...(folder as OdFolder).items, ...((folder as OdFolder).music ?? [])].map((it) => ({ it, folderPath: folder.path }))).map(({ it, folderPath }) => {
        const id = encodeURIComponent(it.id);
        return { id: it.id, name: it.name, kind: it.kind, modified: it.modified, folderPath, size: it.size, ...(it.width ? { width: it.width, height: it.height } : {}), ...(it.duration ? { duration: it.duration } : {}), ...(it.camera ? { camera: it.camera } : {}), ...(it.lat !== undefined && it.lon !== undefined ? { lat: it.lat, lon: it.lon } : {}), ...(it.capturedAt !== undefined ? { capturedAt: it.capturedAt } : {}), ...(it.createdAt !== undefined ? { createdAt: it.createdAt } : {}), thumb: it.kind === "audio" ? "" : `/api/onedrive/thumb/${id}?t=${t}`, full: it.kind !== "image" ? `/api/onedrive/content/${id}?t=${t}` : `/api/onedrive/thumb/${id}?t=${t}&size=big` };
      });
    }
    return Promise.all(nodes.flatMap((folder) => (folder as FolderNode).files.map((f) => ({ f, path: folder.path }))).map(async ({ f, path }) => {
      const file = await f.handle.getFile();
      const url = URL.createObjectURL(file);
      const kind = /\.(mp4|mov|m4v|avi|mkv|webm|wmv|3gp)$/i.test(f.handle.name) ? "video" as const : "image" as const;
      return { id: `${path}/${f.handle.name}`, name: f.handle.name, folderPath: path, kind, modified: file.lastModified, thumb: kind === "image" ? url : "", full: url };
    }));
  }, [source]);

  // Applies a change to the open OneDrive tree everywhere it is kept (screen, session, saved copy).
  const [privateIds, setPrivateIds] = useState<Set<string>>(() => new Set());
  const [encryptedIds, setEncryptedIds] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    if (source !== "onedrive" || !root) return;
    let live = true;
    listPrivateFolders().then((r) => { if (live) setPrivateIds(new Set(r.ids)); }).catch(() => {});
    listEncryptedFolders().then((r) => { if (live) setEncryptedIds(new Set(r.ids)); }).catch(() => {});
    return () => { live = false; };
  }, [source, !!root]);
  const updateOdTree = async (change: (t: OdFolder) => OdFolder) => {
    const current = (libraries.get("onedrive") ?? root) as OdFolder | null;
    if (!current) return;
    const next = change(current);
    libraries.set("onedrive", next);
    setRoot(next);
    const uid = (await supabase.auth.getSession()).data.session?.user.id;
    if (uid) void saveOdTree(uid, next);
  };
  const renameItems = async (items: { id: string; name: string }[]) => {
    let done = 0, failed = 0;
    for (let i = 0; i < items.length; i += 100) {
      const r = await renameOneDriveItems({ data: { items: items.slice(i, i + 100) } });
      done += r.renamed.length; failed += r.failed.length;
      await updateOdTree((t) => updateItemsInTree(t, r.renamed));
    }
    if (failed) throw new Error(`Renamed ${done}; ${failed} couldn't be renamed.`);
    return done;
  };
  const odOps: TreeFileOps<TreeNode> = {
    renameFile: async (id, name) => { await renameItems([{ id, name }]); },
    refresh: async () => {
      const fresh = await loadOneDriveTree(() => {});
      await updateOdTree(() => fresh);
      void listPrivateFolders().then((r) => setPrivateIds(new Set(r.ids))).catch(() => {});
    },
    isPrivate: (f) => !!(f as OdFolder).private || privateIds.has((f as OdFolder).id),
    createPrivateFolder: async (parent, name, pin) => {
      const f = await createPrivateFolder({ data: { parentId: (parent as OdFolder).id, name, pin } });
      setPrivateIds((s) => new Set([...s, f.id]));
      await updateOdTree((t) => addFolderToTree(t, (parent as OdFolder).id, { id: f.id, name: f.name, private: true }));
      const folder: OdFolder = { id: f.id, name: f.name, path: `${parent.path}/${f.name}`, private: true, children: [], items: [], music: [], count: 0, total: 0 };
      return { recoveryKey: f.recoveryKey, folder };
    },
    isEncrypted: (f) => encryptedIds.has((f as OdFolder).id),
    encryptFolder: async (folder, pin, onProgress) => {
      const f = folder as OdFolder;
      const check = await unlockPrivateFolder({ data: { folderId: f.id, pin } });
      if (!check.ok) throw new Error(check.triesLeft ? `Wrong PIN. ${check.triesLeft} tr${check.triesLeft === 1 ? "y" : "ies"} left.` : "Wrong PIN. Too many wrong tries — wait a few minutes.");
      const r = await encryptFolderFiles(f.id, pin, [...f.items, ...(f.music ?? [])], onProgress);
      setEncryptedIds((s) => new Set([...s, f.id]));
      if (r.trashed.length) await updateOdTree((t) => removeFromTree(t, new Set(r.trashed)));
      if (r.failed) throw new Error(`${r.failed} file${r.failed === 1 ? "" : "s"} couldn't be encrypted and stayed unchanged. Try Encrypt Folder again.`);
    },
    browseEncrypted: async (folder, pin) => {
      const { files } = await loadEncryptedFolder((folder as OdFolder).id, pin);
      return files.map(({ id, entry, url }) => ({ id, name: entry.name, kind: entry.kind, modified: entry.modified, size: entry.size, folderPath: folder.path, ...(entry.capturedAt !== undefined ? { capturedAt: entry.capturedAt } : {}), ...(entry.createdAt !== undefined ? { createdAt: entry.createdAt } : {}), thumb: entry.kind === "image" ? url : "", full: url }));
    },
    unlock: async (folder, pin) => (await unlockPrivateFolder({ data: { folderId: (folder as OdFolder).id, pin } })).ok,
    resetPin: async (folder, pin) => (await resetPrivateFolderPin({ data: { folderId: (folder as OdFolder).id, pin } })).recoveryKey,
    resetPinWithKey: async (folder, key, pin) => (await resetPrivateFolderPinWithKey({ data: { folderId: (folder as OdFolder).id, key, pin } })).recoveryKey,
    trashName: "the OneDrive Recycle Bin",
    createFolder: async (parent, name) => {
      const f = await createOneDriveFolder({ data: { parentId: (parent as OdFolder).id, name } });
      await updateOdTree((t) => addFolderToTree(t, (parent as OdFolder).id, f));
    },
    deleteFolder: async (folder) => {
      const r = await trashOneDriveItems({ data: { ids: [(folder as OdFolder).id] } });
      if (r.failed.length) throw new Error("Couldn't delete that folder.");
      await updateOdTree((t) => removeFolderFromTree(t, (folder as OdFolder).id));
    },
    deleteFiles: async (ids) => {
      const failed = new Set<string>();
      for (let i = 0; i < ids.length; i += 200) (await trashOneDriveItems({ data: { ids: ids.slice(i, i + 200) } })).failed.forEach((x) => failed.add(x));
      const gone = new Set(ids.filter((x) => !failed.has(x)));
      const cur = (libraries.get("onedrive") ?? root) as OdFolder | null;
      if (cur) recordTrashed(placedItems(cur).filter((i) => gone.has(i.id)).map((i) => ({ id: i.id, name: i.name, size: i.size })));
      await updateOdTree((t) => removeFromTree(t, gone));
      if (failed.size) throw new Error(`${failed.size} file${failed.size === 1 ? "" : "s"} couldn't be deleted.`);
    },
    paste: async (ids, dest, mode) => {
      const destId = (dest as OdFolder).id;
      let failed = 0, pending = 0;
      const size = mode === "cut" ? 200 : 50;
      for (let i = 0; i < ids.length; i += size) {
        const data = { ids: ids.slice(i, i + size), destId };
        if (mode === "cut") { const r = await moveOneDriveItems({ data }); failed += r.failed.length; await updateOdTree((t) => placeItemsInTree(t, destId, r.moved)); }
        else { const r = await copyOneDriveItems({ data }); failed += r.failed.length; pending += r.pending; await updateOdTree((t) => placeItemsInTree(t, destId, r.copied)); }
      }
      if (pending) toast(`${pending} large file${pending === 1 ? " is" : "s are"} still copying in OneDrive.`);
      if (failed) throw new Error(`${failed} file${failed === 1 ? "" : "s"} couldn't be ${mode === "cut" ? "moved" : "copied"}.`);
    },
    pasteFolder: async (folder, dest, mode) => {
      const data = { ids: [(folder as OdFolder).id], destId: (dest as OdFolder).id };
      if (mode === "cut") {
        const r = await moveOneDriveItems({ data });
        if (r.failed.length) throw new Error("Couldn't move that folder.");
        await updateOdTree((t) => moveFolderInTree(t, data.ids[0]!, data.destId));
      } else {
        const r = await copyOneDriveItems({ data });
        if (r.failed.length) throw new Error("Couldn't copy that folder.");
        toast("The copied folder will appear in the tree after your next sync.");
      }
    },
  };

  const [odToken, setOdToken] = useState("");
  useEffect(() => { if (source === "onedrive") void supabase.auth.getSession().then(({ data }) => setOdToken(encodeURIComponent(data.session?.access_token ?? ""))); }, [source, root]);
  const smartTools: SmartToolActions = {
    trashName: "the OneDrive Recycle Bin",
    thumb: (id) => `/api/onedrive/thumb/${encodeURIComponent(id)}?t=${odToken}`,
    full: (id, kind) => kind === "image" ? `/api/onedrive/thumb/${encodeURIComponent(id)}?t=${odToken}&size=big` : `/api/onedrive/content/${encodeURIComponent(id)}?t=${odToken}`,
    trash: (ids) => odOps.deleteFiles(ids),
    rename: renameItems,
    restore: async (ids) => {
      const restored: string[] = [];
      for (let i = 0; i < ids.length; i += 200) restored.push(...(await restoreOneDriveItems({ data: { ids: ids.slice(i, i + 200) } })).restored);
      return restored;
    },
  };

  const runDemo = async () => {
    const ac = new AbortController();
    scanAbort.current = ac;
    setScanRunning(true);
    setCancelling(false);
    setStep("scanning");
    setTrashName("the Recycle Bin");
    setProgress({ done: 0, total: 0, current: "Preparing sample photos" });
    try {
      const items = await buildDemoLibrary([demo1, demo2, demo3, demo4], onProgress, ac.signal);
      if (ac.signal.aborted) return cancelledScan();
      await finish(items);
      if (ac.signal.aborted) return cancelledScan();
    } finally {
      if (scanAbort.current === ac) scanAbort.current = null;
      setScanRunning(false);
    }
  };

  const doDelete = async (items: MediaItem[]): Promise<string[]> => {
    const gone = new Set<string>();
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(6, items.length) }, async () => {
      while (next < items.length) {
        const item = items[next++];
        if (!item?.remove) continue;
        try { await item.remove(); gone.add(item.id); } catch { /* Retain failed files for retry. */ }
      }
    }));
    if (source === "onedrive") recordTrashed(items.filter((i) => gone.has(i.id)).map((i) => ({ id: i.id, name: i.name, size: i.size })));
    const odTree = libraries.get("onedrive");
    if (source === "onedrive" && odTree) {
      const updated = removeFromTree(odTree, gone);
      libraries.set("onedrive", updated); setRoot(updated);
      const uid = (await supabase.auth.getSession()).data.session?.user.id;
      if (uid) void saveOdTree(uid, updated);
    }
    return [...gone];
  };

  const restart = () => {
    setGroups([]);
    const odTree = libraries.get("onedrive");
    if (source === "onedrive" && odTree && od?.connected !== false) { showOdTree(odTree); return; }
    setRoot(null);
    setStep("connect");
    sessionStorage.removeItem("cb-od-open");
  };

  const logoutOneDrive = async () => {
    try { await disconnectOneDrive(); } catch { /* still sign out locally */ }
    await supabase.auth.signOut();
    setOd({ signedIn: false, connected: false });
    libraries.clear("onedrive");
    sessionStorage.removeItem("cb-od-open");
    void clearLibraryCache();
    clearVault();
    setConnected((c) => c.filter((s) => s !== "onedrive"));
    if (source === "onedrive") {
      setGroups([]);
      setRoot(null);
      setStep("connect");
    }
    toast.success("Logged out of OneDrive.");
  };

  if (minimized) {
    return (
      <main className="flex min-h-screen items-start justify-center pt-6">
        <div className="glass flex items-center gap-3 rounded-full px-5 py-2.5">
          <img src={cloudBreezeLogo.url} alt="" className="h-7 w-10 object-contain" />
          <span className="font-display text-sm font-semibold">Cloud Breeze</span>
          <Button variant="ghost" size="sm" className="rounded-full" onClick={() => setMinimized(false)}>Restore</Button>
        </div>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen flex-col">
      <header className="mx-auto grid w-full max-w-6xl grid-cols-[1fr_auto_1fr] items-start gap-y-2 px-6 py-5">
        <div className="col-start-3 row-start-1 flex items-center justify-self-end gap-1">
          <Button variant="ghost" size="icon" aria-label="Minimize window" title="Minimize" className="size-8 rounded-full text-muted-foreground" onClick={() => setMinimized(true)}>
            <Minus className="size-4" />
          </Button>
          <Button
            variant="ghost" size="icon" aria-label={full ? "Restore window" : "Enlarge window"} title={full ? "Restore" : "Enlarge"}
            className="size-8 rounded-full text-muted-foreground"
            onClick={() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())}
          >
            <Square className="size-3.5" />
          </Button>
          <Button variant="ghost" size="icon" aria-label="Close window" title="Close" className="size-8 rounded-full text-muted-foreground hover:text-destructive" onClick={closeWindow}>
            <X className="size-4" />
          </Button>
        </div>
        <Button variant="ghost" onClick={() => { setGroups([]); setStep("connect"); sessionStorage.removeItem("cb-od-open"); }} className="col-span-3 col-start-1 row-start-2 flex h-auto flex-col items-center justify-self-center gap-3 px-4 py-2">
          <img src={cloudBreezeLogo.url} alt="" className="h-24 w-36 shrink-0 object-contain" />
          <span className="text-center font-display text-2xl font-semibold">Cloud Breeze</span>
        </Button>
        {step !== "connect" && <Button variant="ghost" size="icon" aria-label="Settings" className="col-start-1 row-start-1 justify-self-start rounded-full" onClick={() => setSettingsOpen(true)}>
          <Settings className="size-5" />
        </Button>}
      </header>
      <SettingsPanel open={settingsOpen} onOpenChange={setSettingsOpen} oneDriveSignedIn={connected.includes("onedrive") || !!od?.signedIn} onLogoutOneDrive={logoutOneDrive} />
      <TwoFactorGate />

      {needAllow && step === "connect" && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-background/80 p-6 backdrop-blur-sm">
          <div className="glass w-full max-w-sm animate-rise rounded-2xl p-6 text-center shadow-xl">
            <h3 className="text-xl font-semibold">One more step</h3>
            <p className="mt-2 text-sm text-muted-foreground">Confirm your Microsoft account so Cloud Breeze can look at your OneDrive photos and videos.</p>
            <div className="mt-6 flex justify-center gap-3">
              <Button variant="ghost" onClick={() => setNeedAllow(false)}>Cancel</Button>
              <Button variant="hero" onClick={allowOneDrive}>Continue to Microsoft</Button>
            </div>
          </div>
        </div>
      )}
      {step === "connect" && <ConnectScreen onPick={pick} onDemo={runDemo} connected={connected} onSignInLovable={signInLovable} accountEmail={account} />}
      {step === "folders" && root && <FolderPicker root={root} sourceName="OneDrive" onScan={runScan} browse={browse} browseLibrary={browse} ops={source === "onedrive" ? odOps : undefined} smartTools={source === "onedrive" ? smartTools : undefined} onBack={() => { setStep("connect"); sessionStorage.removeItem("cb-od-open"); }} />}
      {step === "scanning" && <ScanScreen {...progress} onCancel={scanRunning ? cancelScan : undefined} cancelling={cancelling} title={progress.current.startsWith("Found") || progress.current.startsWith("Opening") ? "Opening your OneDrive…" : undefined} />}
      {step === "review" && <ReviewScreen groups={groups} trashName={trashName} onConfirm={doDelete} onRestart={restart} />}
      {step === "done" && (
        <div className="grid min-h-[75vh] animate-rise place-items-center px-6 text-center">
          <div>
            <CheckCircle2 className="mx-auto size-20 text-keep" />
            <h2 className="mt-6 text-4xl font-bold">All cleaned up</h2>
            <p className="mt-3 text-lg text-muted-foreground">
              {result.count} files moved to {trashName} · {fmtBytes(result.bytes)} freed
            </p>
            {result.failed > 0 && <p className="mt-2 text-sm text-destructive">{result.failed} files couldn't be removed.</p>}
            <Button variant="hero" size="xl" className="mt-8" onClick={restart}>Scan again</Button>
          </div>
        </div>
      )}
      <footer className="mt-auto w-full px-6 pb-28 pt-6 text-center">
        <Link to="/privacy" className="text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground">Privacy policy</Link>
      </footer>
    </main>
  );
}
