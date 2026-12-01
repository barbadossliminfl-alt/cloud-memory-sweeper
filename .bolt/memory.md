# Project memory

## Product intent & audience

- Media browsing/viewing application with OneDrive integration for accessing user media.
- Core features include image thumbnails, full image viewing, and video previews.

## Brand personality & voice

- Not yet inferred from available context.

## Visual design & UX direction

- Preview components: thumbnail grids, image viewer, video player.
- Fallback state: "Preview unavailable" message shown when media cannot be loaded or previewed.

## Decisions, constraints & rationale

- Framework: Vite + React.
- Package manager: bun — project has a bun-based lockfile; npm install crashes due to a known npm arborist peer-dependency resolution bug. Use bun for install and dev server.
- Project builds cleanly end-to-end once dependencies are installed via bun.

## Open questions & assumptions

- Whether user reports of "no preview" refer to the dev server/web preview or in-app media preview features (thumbnails/video playback).
- Nature and scope of OneDrive integration (auth flow, API usage, sync model) not yet documented.
- Full feature set beyond media previewing is unclear.