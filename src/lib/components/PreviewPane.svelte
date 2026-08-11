<script lang="ts">
  import { onMount, tick } from "svelte";
  import DOMPurify from "dompurify";
  import katex from "katex";
  import { confirm } from "@tauri-apps/plugin-dialog";
  import { openPath, openUrl } from "@tauri-apps/plugin-opener";
  import { previewDelay } from "$lib/document";
  import { readLocalImage, resolveRelativePath, runningInTauri } from "$lib/native";
  import type { PreviewResult, ThemeMode } from "$lib/types";

  let {
    source,
    documentPath,
    theme,
    refreshToken,
    requestedLine,
    onStatus,
    onScrollLine,
    onOpenMarkdown,
    onNotify,
  } = $props<{
    source: string;
    documentPath: string | null;
    theme: ThemeMode;
    refreshToken: number;
    requestedLine: number | null;
    onStatus: (status: string) => void;
    onScrollLine: (line: number) => void;
    onOpenMarkdown: (path: string) => void;
    onNotify: (message: string, tone?: "info" | "error") => void;
  }>();

  let container: HTMLElement;
  let worker: Worker | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let html = $state("");
  let error = $state("");
  let requestId = 0;
  let lastApplied = 0;
  let manualRefreshSeen = -1;
  let ignoreScrollUntil = 0;

  function resolvedTheme(): "light" | "dark" {
    if (theme === "light" || theme === "dark") return theme;
    return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }

  async function applyResult(result: PreviewResult) {
    if (result.requestId < lastApplied) return;
    lastApplied = result.requestId;
    if (result.error) {
      error = result.error;
      onStatus("预览错误");
      return;
    }
    error = "";
    html = result.html;
    await tick();

    for (const highlight of result.highlights) {
      const original = container.querySelector<HTMLElement>(`pre[data-code-id="${highlight.id}"]`);
      if (!original) continue;
      const sourceLine = original.dataset.sourceLine;
      const template = document.createElement("template");
      template.innerHTML = DOMPurify.sanitize(highlight.html, { ADD_ATTR: ["style"] });
      const replacement = template.content.firstElementChild as HTMLElement | null;
      if (replacement) {
        replacement.classList.add("shiki-block");
        if (sourceLine) replacement.dataset.sourceLine = sourceLine;
        original.replaceWith(replacement);
      }
    }

    hydrateMath();
    await hydrateImages();
    await renderMermaid(result);
    hydrateLinks();
    onStatus(`${Math.round(result.durationMs)} ms`);
  }

  function hydrateMath() {
    for (const placeholder of container.querySelectorAll<HTMLElement>(".math-placeholder")) {
      try {
        katex.render(placeholder.dataset.mathSource ?? placeholder.textContent ?? "", placeholder, {
          displayMode: placeholder.classList.contains("math-display-placeholder"),
          throwOnError: false,
          trust: false,
          strict: "warn",
          output: "htmlAndMathml",
          maxSize: 20,
          maxExpand: 1000,
        });
        placeholder.classList.add("math-ready");
      } catch (mathError) {
        placeholder.textContent = `公式渲染失败：${mathError instanceof Error ? mathError.message : String(mathError)}`;
        placeholder.classList.add("math-error");
      }
    }
  }

  async function hydrateImages() {
    const placeholders = [...container.querySelectorAll<HTMLElement>(".local-image-placeholder")];
    for (const placeholder of placeholders) {
      const sourcePath = placeholder.dataset.localSrc;
      if (!sourcePath || !documentPath || !runningInTauri) {
        placeholder.textContent = "本地图片需要先保存文档";
        continue;
      }
      try {
        const dataUrl = await readLocalImage(documentPath, sourcePath);
        const image = document.createElement("img");
        image.src = dataUrl;
        image.alt = placeholder.dataset.alt ?? "";
        image.loading = "lazy";
        if (placeholder.dataset.sourceLine) image.dataset.sourceLine = placeholder.dataset.sourceLine;
        placeholder.replaceWith(image);
      } catch (imageError) {
        placeholder.textContent = `无法载入图片：${String(imageError)}`;
        placeholder.classList.add("image-error");
      }
    }

    for (const placeholder of container.querySelectorAll<HTMLElement>(".remote-image-placeholder")) {
      const label = placeholder.dataset.alt || "远程图片";
      placeholder.textContent = "";
      const button = document.createElement("button");
      button.type = "button";
      button.className = "load-remote-image";
      button.textContent = `加载远程图片 · ${label}`;
      placeholder.append(button);
    }
  }

  async function renderMermaid(result: PreviewResult) {
    if (!result.diagrams.length) return;
    const { default: mermaid } = await import("mermaid");
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: "strict",
      suppressErrorRendering: true,
      theme: resolvedTheme() === "dark" ? "dark" : "neutral",
      fontFamily: "Segoe UI, system-ui, sans-serif",
    });
    for (const diagram of result.diagrams) {
      const host = container.querySelector<HTMLElement>(`[data-mermaid-id="${diagram.id}"]`);
      if (!host) continue;
      try {
        const rendered = await mermaid.render(`md-editor-${requestId}-${diagram.id}`, diagram.source);
        host.innerHTML = DOMPurify.sanitize(rendered.svg, { USE_PROFILES: { svg: true, svgFilters: true } });
        host.classList.add("mermaid-ready");
      } catch (diagramError) {
        host.textContent = `Mermaid 语法错误：${diagramError instanceof Error ? diagramError.message : String(diagramError)}`;
        host.classList.add("mermaid-error");
      }
    }
  }

  function hydrateLinks() {
    for (const link of container.querySelectorAll<HTMLElement>(".preview-link")) {
      link.title = `${link.dataset.externalHref ?? link.dataset.markdownHref ?? link.dataset.localHref ?? ""}\nCtrl + 单击打开`;
    }
  }

  function requestRender(force = false) {
    if (!worker) return;
    const bytes = new TextEncoder().encode(source).length;
    const delay = previewDelay(bytes);
    if (delay === null && !force) {
      onStatus("预览已暂停");
      return;
    }
    if (timer) clearTimeout(timer);
    onStatus("等待更新");
    timer = setTimeout(() => {
      const id = ++requestId;
      onStatus("正在渲染");
      worker?.postMessage({ requestId: id, source });
    }, force ? 0 : delay ?? 0);
  }

  function nearestSourceLine(): number | null {
    const top = container.getBoundingClientRect().top + 12;
    const nodes = [...container.querySelectorAll<HTMLElement>("[data-source-line]")];
    let candidate: HTMLElement | null = null;
    for (const node of nodes) {
      if (node.getBoundingClientRect().top <= top) candidate = node;
      else break;
    }
    return Number((candidate ?? nodes[0])?.dataset.sourceLine) || null;
  }

  function onScroll() {
    if (performance.now() < ignoreScrollUntil) return;
    requestAnimationFrame(() => {
      const line = nearestSourceLine();
      if (line) onScrollLine(line);
    });
  }

  async function handleClick(event: MouseEvent) {
    const target = event.target as HTMLElement;
    const remote = target.closest<HTMLElement>(".remote-image-placeholder");
    if (remote && target.closest("button")) {
      const sourcePath = remote.dataset.remoteSrc;
      if (!sourcePath) return;
      const image = document.createElement("img");
      image.src = sourcePath;
      image.alt = remote.dataset.alt ?? "";
      image.referrerPolicy = "no-referrer";
      image.loading = "lazy";
      remote.replaceWith(image);
      return;
    }

    const link = target.closest<HTMLElement>(".preview-link");
    if (!link) return;
    event.preventDefault();
    if (!event.ctrlKey) {
      onNotify("按住 Ctrl 再单击以打开链接");
      return;
    }
    if (link.dataset.externalHref) {
      await openUrl(link.dataset.externalHref);
      return;
    }
    const relative = link.dataset.markdownHref ?? link.dataset.localHref;
    if (!relative || !documentPath) return;
    const resolved = await resolveRelativePath(documentPath, relative);
    if (link.dataset.markdownHref) onOpenMarkdown(resolved);
    else if (await confirm(`使用系统默认程序打开？\n${resolved}`, { title: "打开本地文件", kind: "info" })) await openPath(resolved);
  }

  function handleKeydown(event: KeyboardEvent) {
    if (event.key !== "Enter" && event.key !== " ") return;
    const link = (event.target as HTMLElement).closest<HTMLElement>(".preview-link");
    if (!link) return;
    event.preventDefault();
    link.dispatchEvent(new MouseEvent("click", { bubbles: true, ctrlKey: event.ctrlKey }));
  }

  onMount(() => {
    worker = new Worker(new URL("../preview.worker.ts", import.meta.url), { type: "module" });
    worker.addEventListener("message", (event: MessageEvent<PreviewResult>) => void applyResult(event.data));
    worker.addEventListener("error", (event) => {
      error = event.message || "预览线程加载失败";
      onStatus("预览错误");
    });
    worker.addEventListener("messageerror", () => {
      error = "预览线程返回了无法读取的数据";
      onStatus("预览错误");
    });
    container.addEventListener("click", handleClick);
    container.addEventListener("keydown", handleKeydown);
    requestRender(true);
    return () => {
      if (timer) clearTimeout(timer);
      container.removeEventListener("click", handleClick);
      container.removeEventListener("keydown", handleKeydown);
      worker?.terminate();
      worker = null;
    };
  });

  $effect(() => {
    if (worker) requestRender(false);
  });

  $effect(() => {
    if (refreshToken === manualRefreshSeen) return;
    manualRefreshSeen = refreshToken;
    if (worker) requestRender(true);
  });

  $effect(() => {
    const line = requestedLine;
    if (!line || !container) return;
    const nodes = [...container.querySelectorAll<HTMLElement>("[data-source-line]")];
    const target = nodes.reduce<HTMLElement | null>((best, node) => {
      const value = Number(node.dataset.sourceLine);
      if (!Number.isFinite(value) || value > line) return best;
      if (!best || value > Number(best.dataset.sourceLine)) return node;
      return best;
    }, null);
    if (target) {
      ignoreScrollUntil = performance.now() + 220;
      container.scrollTo({ top: target.offsetTop - 24, behavior: "auto" });
    }
  });
</script>

<section class="preview-scroller" bind:this={container} aria-label="Markdown 预览" onscroll={onScroll}>
  {#if error}
    <div class="preview-error"><strong>无法生成预览</strong><span>{error}</span></div>
  {:else if html}
    <article class="markdown-body">{@html html}</article>
  {:else}
    <div class="preview-empty">开始输入后，预览会出现在这里。</div>
  {/if}
</section>
