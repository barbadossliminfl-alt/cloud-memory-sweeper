export type MediaKind = "image" | "video";

export interface MediaItem {
  id: string;
  name: string;
  path: string;
  kind: MediaKind;
  size: number;
  modified: number;
  width: number;
  height: number;
  duration?: number;
  /** 64-bit perceptual hashes as hex strings (one per sampled frame for video). */
  phash: string[];
  /** Content fingerprint for exact matches. */
  digest: string;
  previewUrl: string;
  posterUrl?: string;
  /** Source-specific handle used to read/delete the file. */
  file?: File;
  remove?: () => Promise<void>;
}

export interface DuplicateGroup {
  id: string;
  items: MediaItem[];
  bestId: string;
  exact: boolean;
}
