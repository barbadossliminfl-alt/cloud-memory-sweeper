<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules
- Folder and library media names use the shared rename dialog and existing cached-tree rename operation; viewer navigation follows the filtered photo order across month pages without reloading the drive.
- OneDrive thumbnails buffer upstream bytes, retry transient failures with bounded attempts, try a smaller poster for video-processing errors, and preserve authentication failures; provider cooldowns pass to the scanner without early retries, and unavailable UI posters never become duplicate evidence.
- Keep music in a separate OneDrive tree collection so library browsing can include audio without changing photo/video duplicate-search counts; reuse the shared media viewer and date-sorting helpers for full-library browsing.
- Load the OneDrive popup helper only inside createClientOnlyFn via dynamic import; its browser-only module must not enter SSR imports.
- Duplicate detection runs in the browser (src/lib/dedupe): dHash perceptual hashes + partial SHA-256; keeps scans fast and files never leave the PC.
- Each photo source exposes MediaItem with its own `remove()` so review/delete UI stays source-agnostic.
- OneDrive is per user: visitors sign in with Microsoft (Cloud auth), then grant OneDrive via the App User Connector; encrypted keys live in app_user_connections and all Graph calls go through src/lib/onedrive.server.ts with the user id. Thumbnails are proxied same-origin and authorized by the session token.
- OneDrive folder tree is loaded via Graph drive delta, one page per server call looped from the browser; avoids per-folder crawls that hang on large drives and hit Worker request limits.
- Keep populated trees, pending loads, and the active screen in a window-owned library session (not a component-owned ref); React remounts must reuse them and mirror the OneDrive tree to a per-user IndexedDB cache (wiped only on manual logout) so reloads and relaunches reopen it without re-reading. OneDrive sign-in persists across launches; only the settings logout signs out.
- Portal media viewer windows to document.body so animated or transformed gallery containers cannot displace the fixed player outside the viewport.
- Duplicate matching uses browser crop fingerprints and optional capture/camera metadata only with visual evidence; metadata alone cannot establish identity.
- Year review assigns each complete duplicate group to the recommended file's capture date (modified date fallback), avoiding split groups and repeated trash actions across pages.
- Entire Library maps the cached tree in one batch with one session lookup; retain its load promise across navigation and reuse one month formatter to keep large libraries responsive.
- Library month grouping uses capture metadata, then original filesystem creation metadata; missing original dates stay Undated rather than being assigned upload or modification dates.
- OneDrive file operations (create folder, move, copy, trash) run as server functions and then patch the cached tree in place; avoids re-reading the whole drive after each change.
- Smart Tools (bursts, clutter, space hogs, name repair, devices, locations) are pure analyses of the cached OneDrive tree in src/lib/smart-tools.ts; no extra scanning. The trash vault is a per-PC record (localStorage) of files the app trashed, restored via Graph restore, because Graph can't list a personal OneDrive recycle bin.
- OneDrive private folders hold a .cb-vault.json with a salted PBKDF2 PIN hash; PIN checks run server-side and unlock lasts only for the current screen session, because Graph cannot reach the native Personal Vault.
- Location place names use OpenStreetMap reverse lookups of stable grid-cell centres; validate GPS and response proximity, preserve coordinate signs, and cache by signed coordinates so unrelated results and stale labels cannot mislabel groups. Only grid-cell centre coordinates leave the PC, with lookups spaced one second apart.
- Photo GPS AI checks are a separate opt-in upload workflow using authenticated AI Gateway server functions; resize photos in the browser, validate structured evidence, treat weak evidence as inconclusive, and never mutate media metadata or the cached tree.
- Face matching runs fully in the browser with @vladmandic/face-api (models served from public/models/faces, engine dynamically imported); a window-owned background indexer stores face descriptors per photo in the per-PC IndexedDB cb-face-index using the fast TinyFaceDetector with prefetched previews and batched writes (SSD MobileNet only for the photo the user opens), so searches are instant and photos never leave the PC.
- Private-folder PINs lock after 5 wrong tries (backoff stored in .cb-vault.json) because a 6-digit PIN is otherwise brute-forceable; pages send no Referer so URL session tokens never leak to OneDrive or other sites.
- 2FA uses Cloud Auth MFA (supabase.auth.mfa); TwoFactorGate blocks the app at aal1 when a verified factor exists, so the 2FA check isn't bypassable by the UI alone.
- Private-folder PIN reset has two free paths: authenticator (aal2) or a one-time recovery key (CB-XXXX-XXXX-XXXX-XXXX, 80 bits) whose salted hash lives in .cb-vault.json; every create/reset issues a new key shown once, and wrong keys share the PIN lockout counter. No SMS/email because those cost money or need a domain.
- Entire Library resolves place names in the background via src/lib/place-lookup.ts (same grid cells, cache and 1 req/s limit as Locations), and geotagged files index "location/place/gps" plus coordinates, so place searches work without opening Smart Tools.
- Microsoft sign-in re-reads real session state on each OneDrive click, renews once on auth errors, then clears the dead session locally (src/lib/auth-errors.ts); prevents stuck "Couldn't open OneDrive"/popup loops.
- OneDrive permission handoff: the return page also posts via BroadcastChannel + localStorage ("cb-od-oauth") and the app finishes a stored result on load; Microsoft pages can sever window.opener (esp. on phones), which made approvals vanish silently.
- OneDrive is the only media source (iCloud/Google removed for focus).
- Private-folder AES-256-GCM encryption runs in the browser (src/lib/vault-crypto.ts, vault-client.ts) with a key derived from the PIN and never stored; files become random-named .cbe ciphertext and names/metadata live in an encrypted manifest in .cb-vault.json, so encrypted folders cannot support PIN reset (server refuses).
