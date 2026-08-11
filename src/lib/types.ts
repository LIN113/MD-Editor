export type ViewMode = "edit" | "split" | "preview";
export type ThemeMode = "system" | "light" | "dark";
export type LineEnding = "LF" | "CRLF";

export interface DocumentPayload {
  path: string;
  content: string;
  hasBom: boolean;
  lineEnding: LineEnding;
  modifiedMs: number;
  size: number;
}

export interface DocumentState {
  path: string | null;
  title: string;
  content: string;
  savedContent: string;
  hasBom: boolean;
  savedHasBom: boolean;
  lineEnding: LineEnding;
  savedLineEnding: LineEnding;
  savedModifiedMs: number | null;
  size: number;
  dirty: boolean;
}

export interface AppSettings {
  theme: ThemeMode;
  splitRatio: number;
  syncScroll: boolean;
  recentFiles: string[];
}

export interface RecoveryRecord {
  path: string | null;
  content: string;
  lineEnding: LineEnding;
  hasBom: boolean;
  savedModifiedMs: number | null;
  savedAtMs: number;
}

export interface FileMetadata {
  exists: boolean;
  modifiedMs: number | null;
  size: number | null;
}

export interface SaveResult {
  status: "saved" | "conflict";
  modifiedMs: number | null;
  size: number | null;
}

export interface PreviewDiagram {
  id: string;
  source: string;
}

export interface PreviewHighlight {
  id: string;
  html: string;
}

export interface PreviewResult {
  requestId: number;
  html: string;
  diagrams: PreviewDiagram[];
  highlights: PreviewHighlight[];
  durationMs: number;
  error?: string;
}
