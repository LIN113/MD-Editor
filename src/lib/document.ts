import type { AppSettings, DocumentState, LineEnding } from "./types";

export const DEFAULT_CONTENT = `# 欢迎使用 MD Editor

这是一个安静、专注的本地 Markdown 编辑器。

- 使用顶部的分段控件切换编辑、分栏和预览
- 按 **Ctrl+S** 保存
- 支持 GFM、KaTeX 与 Mermaid

行内公式：$E = mc^2$

$$
\\int_{-\\infty}^{\\infty} e^{-x^2}\\,dx = \\sqrt{\\pi}
$$

\`\`\`mermaid
flowchart LR
  A[Markdown] --> B[安全预览]
  B --> C[专注写作]
\`\`\`
`;

export const defaultSettings = (): AppSettings => ({
  theme: "system",
  splitRatio: 0.5,
  syncScroll: true,
  recentFiles: [],
});

export function createDocument(content = ""): DocumentState {
  return {
    path: null,
    title: "未命名.md",
    content,
    savedContent: content,
    hasBom: false,
    savedHasBom: false,
    lineEnding: "LF",
    savedLineEnding: "LF",
    savedModifiedMs: null,
    size: new TextEncoder().encode(content).length,
    dirty: false,
  };
}

export function fileName(path: string): string {
  return path.split(/[\\/]/).filter(Boolean).at(-1) ?? path;
}

export function documentFromPayload(payload: {
  path: string;
  content: string;
  hasBom: boolean;
  lineEnding: LineEnding;
  modifiedMs: number;
  size: number;
}): DocumentState {
  return {
    path: payload.path,
    title: fileName(payload.path),
    content: payload.content,
    savedContent: payload.content,
    hasBom: payload.hasBom,
    savedHasBom: payload.hasBom,
    lineEnding: payload.lineEnding,
    savedLineEnding: payload.lineEnding,
    savedModifiedMs: payload.modifiedMs,
    size: payload.size,
    dirty: false,
  };
}

export function countWords(content: string): number {
  const cjk = content.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu)?.length ?? 0;
  const latin = content
    .replace(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu, " ")
    .trim()
    .match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu)?.length ?? 0;
  return cjk + latin;
}

export function formatBytes(value: number): string {
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(value < 10 * 1024 ? 1 : 0)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

export function previewDelay(byteLength: number): number | null {
  if (byteLength > 2 * 1024 * 1024) return null;
  return byteLength > 500 * 1024 ? 650 : 140;
}

export function addRecent(files: string[], path: string): string[] {
  return [path, ...files.filter((item) => item.toLocaleLowerCase() !== path.toLocaleLowerCase())].slice(0, 10);
}
