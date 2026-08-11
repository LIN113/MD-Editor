/// <reference lib="webworker" />

import { createHighlighterCore, type HighlighterCore } from "@shikijs/core";
import { createJavaScriptRegexEngine } from "@shikijs/engine-javascript";
import { defaultSchema, type Options as SanitizeSchema } from "rehype-sanitize";
import rehypeSanitize from "rehype-sanitize";
import rehypeStringify from "rehype-stringify";
import remarkFrontmatter from "remark-frontmatter";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";
import type { PreviewDiagram, PreviewHighlight, PreviewResult } from "./types";

type Node = {
  type?: string;
  tagName?: string;
  value?: string;
  properties?: Record<string, unknown>;
  children?: Node[];
  position?: { start?: { line?: number } };
  data?: { hProperties?: Record<string, unknown> };
};

interface RenderRequest {
  requestId: number;
  source: string;
}

const languageAliases: Record<string, string> = {
  js: "javascript",
  jsx: "javascript",
  ts: "typescript",
  tsx: "typescript",
  shell: "bash",
  sh: "bash",
  ps1: "powershell",
  pwsh: "powershell",
  py: "python",
  rs: "rust",
  golang: "go",
  cxx: "cpp",
  h: "cpp",
  yml: "yaml",
  md: "markdown",
};

const supportedLanguages = new Set([
  "javascript",
  "typescript",
  "json",
  "html",
  "css",
  "bash",
  "powershell",
  "python",
  "rust",
  "go",
  "java",
  "c",
  "cpp",
  "sql",
  "yaml",
  "markdown",
]);

let highlighterPromise: Promise<HighlighterCore> | null = null;

function getHighlighter(): Promise<HighlighterCore> {
  highlighterPromise ??= createHighlighterCore({
    themes: [import("@shikijs/themes/github-light"), import("@shikijs/themes/github-dark")],
    langs: [
      import("@shikijs/langs/javascript"),
      import("@shikijs/langs/typescript"),
      import("@shikijs/langs/json"),
      import("@shikijs/langs/html"),
      import("@shikijs/langs/css"),
      import("@shikijs/langs/bash"),
      import("@shikijs/langs/powershell"),
      import("@shikijs/langs/python"),
      import("@shikijs/langs/rust"),
      import("@shikijs/langs/go"),
      import("@shikijs/langs/java"),
      import("@shikijs/langs/c"),
      import("@shikijs/langs/cpp"),
      import("@shikijs/langs/sql"),
      import("@shikijs/langs/yaml"),
      import("@shikijs/langs/markdown"),
    ],
    engine: createJavaScriptRegexEngine(),
  });
  return highlighterPromise;
}

function sourceLinePlugin() {
  return (tree: Node) => {
    const visit = (node: Node) => {
      if (node.position?.start?.line && node.type !== "text" && node.type !== "root") {
        node.data ??= {};
        node.data.hProperties ??= {};
        node.data.hProperties["data-source-line"] = node.position.start.line;
      }
      node.children?.forEach(visit);
    };
    visit(tree);
  };
}

function textContent(node: Node): string {
  if (node.type === "text") return node.value ?? "";
  return node.children?.map(textContent).join("") ?? "";
}

function classList(node: Node): string[] {
  const value = node.properties?.className;
  if (Array.isArray(value)) return value.map(String);
  if (typeof value === "string") return value.split(/\s+/);
  return [];
}

function processingPlugin(diagrams: PreviewDiagram[], codeBlocks: { id: string; lang: string; source: string }[]) {
  return (tree: Node) => {
    const visit = (node: Node) => {
      if (!node.children) return;
      node.children = node.children.map((child) => {
        const childClasses = classList(child);
        if (child.tagName === "code" && childClasses.includes("math-inline")) {
          return {
            type: "element",
            tagName: "span",
            properties: {
              className: ["math-placeholder", "math-inline-placeholder"],
              dataMathSource: textContent(child),
              dataSourceLine: child.properties?.dataSourceLine,
              ariaLabel: "行内数学公式",
            },
            children: [{ type: "text", value: textContent(child) }],
          };
        }

        if (
          child.tagName === "pre" &&
          child.children?.[0]?.tagName === "code" &&
          classList(child.children[0]).includes("math-display")
        ) {
          return {
            type: "element",
            tagName: "div",
            properties: {
              className: ["math-placeholder", "math-display-placeholder"],
              dataMathSource: textContent(child.children[0]),
              dataSourceLine: child.properties?.dataSourceLine,
              ariaLabel: "块级数学公式",
            },
            children: [{ type: "text", value: textContent(child.children[0]) }],
          };
        }

        if (child.tagName === "img") {
          const source = String(child.properties?.src ?? "");
          const alt = String(child.properties?.alt ?? "图片");
          const remote = /^https?:\/\//i.test(source);
          return {
            type: "element",
            tagName: "span",
            properties: {
              className: [remote ? "remote-image-placeholder" : "local-image-placeholder"],
              [remote ? "dataRemoteSrc" : "dataLocalSrc"]: source,
              dataAlt: alt,
              dataSourceLine: child.properties?.dataSourceLine,
              role: "img",
              ariaLabel: alt,
            },
            children: [
              {
                type: "text",
                value: remote ? `远程图片已阻止 · ${alt}` : `正在载入图片 · ${alt}`,
              },
            ],
          };
        }

        if (child.tagName === "a") {
          const href = String(child.properties?.href ?? "");
          child.properties ??= {};
          delete child.properties.href;
          child.properties.tabIndex = 0;
          child.properties.role = "link";
          child.properties.className = ["preview-link"];
          if (/^https?:\/\//i.test(href)) child.properties.dataExternalHref = href;
          else if (/\.(md|markdown)(?:#.*)?$/i.test(href)) child.properties.dataMarkdownHref = href;
          else child.properties.dataLocalHref = href;
        }

        if (child.tagName === "pre" && child.children?.[0]?.tagName === "code") {
          const code = child.children[0];
          const languageClass = classList(code).find((name) => name.startsWith("language-"));
          const rawLanguage = languageClass?.slice("language-".length).toLocaleLowerCase() ?? "";
          const language = languageAliases[rawLanguage] ?? rawLanguage;
          if (language === "mermaid") {
            const id = `mermaid-${diagrams.length}`;
            diagrams.push({ id, source: textContent(code) });
            return {
              type: "element",
              tagName: "div",
              properties: {
                className: ["mermaid-placeholder"],
                dataMermaidId: id,
                dataSourceLine: child.properties?.dataSourceLine,
              },
              children: [{ type: "text", value: "正在绘制 Mermaid 图表…" }],
            };
          }
          if (supportedLanguages.has(language)) {
            const id = `code-${codeBlocks.length}`;
            child.properties ??= {};
            child.properties.dataCodeId = id;
            codeBlocks.push({ id, lang: language, source: textContent(code) });
          }
        }

        visit(child);
        return child;
      });
    };
    visit(tree);
  };
}

async function render(request: RenderRequest): Promise<PreviewResult> {
  const started = performance.now();
  const diagrams: PreviewDiagram[] = [];
  const codeBlocks: { id: string; lang: string; source: string }[] = [];
  const schema: SanitizeSchema = {
    ...defaultSchema,
    attributes: {
      ...defaultSchema.attributes,
      "*": [...(defaultSchema.attributes?.["*"] ?? []), "dataSourceLine"],
      code: [["className", /^language-./, "math-inline", "math-display"]],
    },
  };

  const file = await unified()
    .use(remarkParse)
    .use(remarkFrontmatter, ["yaml"])
    .use(remarkGfm)
    .use(remarkMath)
    .use(sourceLinePlugin)
    .use(remarkRehype)
    .use(rehypeSanitize, schema)
    .use(processingPlugin, diagrams, codeBlocks)
    .use(rehypeStringify)
    .process(request.source);

  const highlights: PreviewHighlight[] = [];
  if (codeBlocks.length) {
    const highlighter = await getHighlighter();
    for (const block of codeBlocks) {
      highlights.push({
        id: block.id,
        html: highlighter.codeToHtml(block.source, {
          lang: block.lang,
          themes: { light: "github-light", dark: "github-dark" },
          defaultColor: false,
        }),
      });
    }
  }

  return {
    requestId: request.requestId,
    html: String(file),
    diagrams,
    highlights,
    durationMs: performance.now() - started,
  };
}

self.addEventListener("message", async (event: MessageEvent<RenderRequest>) => {
  try {
    self.postMessage(await render(event.data));
  } catch (error) {
    const result: PreviewResult = {
      requestId: event.data.requestId,
      html: "",
      diagrams: [],
      highlights: [],
      durationMs: 0,
      error: error instanceof Error ? error.message : String(error),
    };
    self.postMessage(result);
  }
});
