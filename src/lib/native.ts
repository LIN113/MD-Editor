import { invoke } from "@tauri-apps/api/core";
import { open, save } from "@tauri-apps/plugin-dialog";
import type {
  AppSettings,
  DocumentPayload,
  FileMetadata,
  RecoveryRecord,
  SaveResult,
} from "./types";

type TauriWindow = Window & {
  __TAURI_INTERNALS__?: { invoke?: unknown };
};

export const runningInTauri =
  typeof window !== "undefined" &&
  typeof (window as TauriWindow).__TAURI_INTERNALS__?.invoke === "function";

export async function chooseMarkdownFile(): Promise<string | null> {
  if (!runningInTauri) return null;
  const selected = await open({
    multiple: false,
    directory: false,
    title: "打开 Markdown 文档",
    filters: [{ name: "Markdown", extensions: ["md", "markdown"] }],
  });
  return typeof selected === "string" ? selected : null;
}

export async function chooseSavePath(defaultPath?: string): Promise<string | null> {
  if (!runningInTauri) return null;
  return save({
    title: "保存 Markdown 文档",
    defaultPath,
    filters: [{ name: "Markdown", extensions: ["md", "markdown"] }],
  });
}

export const readDocument = (path: string) => invoke<DocumentPayload>("read_document", { path });

export const saveDocument = (request: {
  path: string;
  content: string;
  lineEnding: string;
  hasBom: boolean;
  expectedModifiedMs: number | null;
  force: boolean;
}) => invoke<SaveResult>("save_document", request);

export const getFileMetadata = (path: string) => invoke<FileMetadata>("file_metadata", { path });
export const loadSettings = () => invoke<AppSettings>("load_settings");
export const saveSettings = (settings: AppSettings) => invoke<void>("save_settings", { settings });
export const saveRecovery = (record: RecoveryRecord) => invoke<void>("save_recovery", { record });
export const loadRecovery = () => invoke<RecoveryRecord | null>("load_recovery");
export const discardRecovery = () =>
  runningInTauri ? invoke<void>("discard_recovery") : Promise.resolve();
export const resolveRelativePath = (documentPath: string, target: string) =>
  invoke<string>("resolve_relative_path", { documentPath, target });
export const readLocalImage = (documentPath: string, source: string) =>
  invoke<string>("read_local_image", { documentPath, source });
export const getStartupFile = () => invoke<string | null>("startup_file");
export const exitApplication = () => invoke<void>("exit_application");
