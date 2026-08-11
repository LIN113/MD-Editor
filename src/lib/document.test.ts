import { describe, expect, it } from "vitest";
import {
  addRecent,
  countWords,
  createDocument,
  fileName,
  formatBytes,
  previewDelay,
} from "./document";

describe("document helpers", () => {
  it("creates a clean UTF-8/LF document", () => {
    const document = createDocument("你好");
    expect(document.content).toBe("你好");
    expect(document.lineEnding).toBe("LF");
    expect(document.hasBom).toBe(false);
    expect(document.dirty).toBe(false);
  });

  it("counts CJK characters and Latin words", () => {
    expect(countWords("你好 Markdown editor 2026")).toBe(5);
  });

  it("keeps recent files unique and bounded", () => {
    const existing = Array.from({ length: 10 }, (_, index) => `C:\\notes\\${index}.md`);
    const updated = addRecent(existing, "c:\\NOTES\\4.md");
    expect(updated).toHaveLength(10);
    expect(updated[0]).toBe("c:\\NOTES\\4.md");
    expect(updated.filter((path) => path.toLowerCase().endsWith("4.md"))).toHaveLength(1);
  });

  it("uses the agreed preview tiers", () => {
    expect(previewDelay(10_000)).toBe(140);
    expect(previewDelay(600 * 1024)).toBe(650);
    expect(previewDelay(3 * 1024 * 1024)).toBeNull();
  });

  it("formats paths and byte sizes", () => {
    expect(fileName("C:\\notes\\today.md")).toBe("today.md");
    expect(fileName("/notes/today.md")).toBe("today.md");
    expect(formatBytes(1024)).toBe("1.0 KB");
    expect(formatBytes(1024 * 1024)).toBe("1.0 MB");
  });
});
