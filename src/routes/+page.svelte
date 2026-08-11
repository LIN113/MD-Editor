<script lang="ts">
  import { onMount } from "svelte";
  import { Menu } from "@tauri-apps/api/menu";
  import { getCurrentWindow } from "@tauri-apps/api/window";
  import MarkdownEditor from "$lib/components/MarkdownEditor.svelte";
  import PreviewPane from "$lib/components/PreviewPane.svelte";
  import StatusBar from "$lib/components/StatusBar.svelte";
  import Toolbar from "$lib/components/Toolbar.svelte";
  import Welcome from "$lib/components/Welcome.svelte";
  import Icon from "$lib/components/Icon.svelte";
  import {
    addRecent,
    countWords,
    createDocument,
    defaultSettings,
    documentFromPayload,
    fileName,
    formatBytes,
  } from "$lib/document";
  import {
    chooseMarkdownFile,
    chooseSavePath,
    discardRecovery,
    exitApplication,
    getFileMetadata,
    getStartupFile,
    loadRecovery,
    loadSettings,
    readDocument,
    runningInTauri,
    saveDocument,
    saveRecovery,
    saveSettings,
  } from "$lib/native";
  import type { AppSettings, DocumentState, RecoveryRecord, ThemeMode, ViewMode } from "$lib/types";

  let currentDocument = $state<DocumentState>(createDocument());
  let settings = $state<AppSettings>(defaultSettings());
  let hasDocument = $state(false);
  let mode = $state<ViewMode>("split");
  let editor = $state<MarkdownEditor>();
  let line = $state(1);
  let column = $state(1);
  let previewStatus = $state("就绪");
  let refreshToken = $state(0);
  let previewRequestedLine = $state<number | null>(null);
  let settingsOpen = $state(false);
  let modal = $state<"none" | "unsaved" | "recovery" | "conflict">("none");
  let recovery = $state<RecoveryRecord | null>(null);
  let conflictExternalContent = $state("");
  let showDiff = $state(false);
  let toast = $state<{ message: string; tone: "info" | "error" } | null>(null);
  let draggingFile = $state(false);
  let settingsReady = false;
  let pendingAction: (() => Promise<void>) | null = null;
  let scrollLockUntil = 0;
  let externalConflictPath: string | null = null;
  let toastTimer: ReturnType<typeof setTimeout> | null = null;

  const words = $derived(countWords(currentDocument.content));
  const bytes = $derived(formatBytes(new TextEncoder().encode(currentDocument.content).length));

  function notify(message: string, tone: "info" | "error" = "info") {
    toast = { message, tone };
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (toast = null), 3200);
  }

  function recomputeDirty() {
    currentDocument.dirty =
      currentDocument.content !== currentDocument.savedContent ||
      currentDocument.lineEnding !== currentDocument.savedLineEnding ||
      currentDocument.hasBom !== currentDocument.savedHasBom;
  }

  function updateContent(value: string) {
    currentDocument.content = value;
    currentDocument.size = new TextEncoder().encode(value).length;
    recomputeDirty();
  }

  function rememberFile(path: string) {
    settings.recentFiles = addRecent(settings.recentFiles, path);
  }

  async function doOpen(path: string) {
    try {
      const payload = await readDocument(path);
      currentDocument = documentFromPayload(payload);
      hasDocument = true;
      mode = "split";
      rememberFile(path);
      externalConflictPath = null;
      modal = "none";
      await discardRecovery();
      requestAnimationFrame(() => editor?.focus());
    } catch (error) {
      settings.recentFiles = settings.recentFiles.filter((item) => item !== path);
      notify(`无法打开文档：${String(error)}`, "error");
    }
  }

  async function requestAction(action: () => Promise<void>) {
    if (!currentDocument.dirty || !hasDocument) {
      await action();
      return;
    }
    pendingAction = action;
    modal = "unsaved";
  }

  async function newDocument() {
    await requestAction(async () => {
      currentDocument = createDocument();
      hasDocument = true;
      mode = "edit";
      await discardRecovery();
      requestAnimationFrame(() => editor?.focus());
    });
  }

  async function openDocument(path?: string) {
    const selected = path ?? (await chooseMarkdownFile());
    if (!selected) return;
    if (!/\.(md|markdown)$/i.test(selected)) {
      notify("请选择 .md 或 .markdown 文件", "error");
      return;
    }
    await requestAction(() => doOpen(selected));
  }

  async function saveCurrent(force = false, saveAs = false): Promise<boolean> {
    if (!hasDocument) return false;
    let path = currentDocument.path;
    if (!path || saveAs) {
      path = await chooseSavePath(path ?? "未命名.md");
      if (!path) return false;
      if (!/\.(md|markdown)$/i.test(path)) path += ".md";
    }
    try {
      const result = await saveDocument({
        path,
        content: currentDocument.content,
        lineEnding: currentDocument.lineEnding,
        hasBom: currentDocument.hasBom,
        expectedModifiedMs: saveAs ? null : currentDocument.savedModifiedMs,
        force: force || saveAs || currentDocument.path === null,
      });
      if (result.status === "conflict") {
        await prepareConflict(path);
        return false;
      }
      currentDocument.path = path;
      currentDocument.title = fileName(path);
      currentDocument.savedContent = currentDocument.content;
      currentDocument.savedLineEnding = currentDocument.lineEnding;
      currentDocument.savedHasBom = currentDocument.hasBom;
      currentDocument.savedModifiedMs = result.modifiedMs;
      currentDocument.size = result.size ?? currentDocument.size;
      currentDocument.dirty = false;
      rememberFile(path);
      await discardRecovery();
      notify("已保存");
      return true;
    } catch (error) {
      notify(`保存失败：${String(error)}`, "error");
      return false;
    }
  }

  async function prepareConflict(path: string) {
    externalConflictPath = path;
    showDiff = false;
    try {
      conflictExternalContent = (await readDocument(path)).content;
    } catch {
      conflictExternalContent = "";
    }
    modal = "conflict";
  }

  async function finishUnsaved(choice: "save" | "discard" | "cancel") {
    if (choice === "cancel") {
      modal = "none";
      pendingAction = null;
      return;
    }
    if (choice === "save" && !(await saveCurrent())) return;
    if (choice === "discard") await discardRecovery();
    const action = pendingAction;
    pendingAction = null;
    modal = "none";
    if (action) await action();
  }

  async function resolveConflict(choice: "reload" | "keep" | "overwrite") {
    const path = externalConflictPath;
    modal = "none";
    showDiff = false;
    if (!path) return;
    if (choice === "reload") await doOpen(path);
    else if (choice === "overwrite") await saveCurrent(true);
    else {
      const metadata = await getFileMetadata(path);
      currentDocument.savedModifiedMs = metadata.modifiedMs;
      currentDocument.dirty = true;
      notify("已保留当前内容；下次保存会覆盖磁盘版本");
    }
    externalConflictPath = null;
  }

  async function restoreDraft() {
    if (!recovery) return;
    if (recovery.path) {
      try {
        const disk = await readDocument(recovery.path);
        currentDocument = documentFromPayload(disk);
      } catch {
        currentDocument = createDocument();
        currentDocument.title = fileName(recovery.path);
      }
      currentDocument.path = recovery.path;
    } else currentDocument = createDocument();
    currentDocument.content = recovery.content;
    currentDocument.lineEnding = recovery.lineEnding;
    currentDocument.hasBom = recovery.hasBom;
    currentDocument.dirty = true;
    hasDocument = true;
    mode = "split";
    modal = "none";
    recovery = null;
    notify("已恢复上次未保存的内容");
  }

  async function discardDraft() {
    await discardRecovery();
    recovery = null;
    modal = "none";
  }

  function toggleLineEnding() {
    currentDocument.lineEnding = currentDocument.lineEnding === "LF" ? "CRLF" : "LF";
    recomputeDirty();
    notify(`保存时将使用 ${currentDocument.lineEnding}`);
  }

  function setTheme(theme: ThemeMode) {
    settings.theme = theme;
  }

  function onEditorScroll(lineNumber: number) {
    if (!settings.syncScroll || performance.now() < scrollLockUntil || mode !== "split") return;
    scrollLockUntil = performance.now() + 100;
    previewRequestedLine = lineNumber;
  }

  function onPreviewScroll(lineNumber: number) {
    if (!settings.syncScroll || performance.now() < scrollLockUntil || mode !== "split") return;
    scrollLockUntil = performance.now() + 100;
    editor?.scrollToLine(lineNumber);
  }

  function beginSplitDrag(event: PointerEvent) {
    const target = event.currentTarget as HTMLElement;
    const workspace = target.parentElement;
    if (!workspace) return;
    target.setPointerCapture(event.pointerId);
    const move = (moveEvent: PointerEvent) => {
      const rect = workspace.getBoundingClientRect();
      settings.splitRatio = Math.min(
        0.75,
        Math.max(0.25, (moveEvent.clientX - rect.left) / rect.width),
      );
    };
    const end = () => {
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", end);
      target.removeEventListener("pointercancel", end);
    };
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", end);
    target.addEventListener("pointercancel", end);
  }

  function buildDiffRows() {
    const local = currentDocument.content.split("\n");
    const external = conflictExternalContent.split("\n");
    const rows: { number: number; local: string; external: string; changed: boolean }[] = [];
    const length = Math.max(local.length, external.length);
    for (let index = 0; index < length && rows.length < 160; index += 1) {
      if (local[index] !== external[index] || rows.length) {
        rows.push({
          number: index + 1,
          local: local[index] ?? "",
          external: external[index] ?? "",
          changed: local[index] !== external[index],
        });
      }
    }
    return rows;
  }

  async function setupMenu() {
    const menu = await Menu.new({
      items: [
        {
          text: "文件",
          items: [
            { id: "new", text: "新建", accelerator: "Ctrl+N", action: () => void newDocument() },
            { id: "open", text: "打开…", accelerator: "Ctrl+O", action: () => void openDocument() },
            { id: "save", text: "保存", accelerator: "Ctrl+S", action: () => void saveCurrent() },
            {
              id: "save-as",
              text: "另存为…",
              accelerator: "Ctrl+Shift+S",
              action: () => void saveCurrent(false, true),
            },
          ],
        },
        {
          text: "编辑",
          items: [
            {
              id: "find",
              text: "查找",
              accelerator: "Ctrl+F",
              action: () => editor?.showSearch(false),
            },
            {
              id: "replace",
              text: "替换",
              accelerator: "Ctrl+H",
              action: () => editor?.showSearch(true),
            },
          ],
        },
        {
          text: "视图",
          items: [
            { id: "edit", text: "编辑", accelerator: "Ctrl+1", action: () => (mode = "edit") },
            { id: "split", text: "分栏", accelerator: "Ctrl+2", action: () => (mode = "split") },
            {
              id: "preview",
              text: "预览",
              accelerator: "Ctrl+3",
              action: () => (mode = "preview"),
            },
            {
              id: "refresh",
              text: "刷新预览",
              accelerator: "Ctrl+Shift+P",
              action: () => (refreshToken += 1),
            },
            {
              id: "settings",
              text: "设置",
              accelerator: "Ctrl+,",
              action: () => (settingsOpen = !settingsOpen),
            },
          ],
        },
      ],
    });
    await menu.setAsAppMenu();
  }

  function keyboard(event: KeyboardEvent) {
    if (!event.ctrlKey) return;
    const key = event.key.toLocaleLowerCase();
    const actions: Record<string, () => void> = {
      n: () => void newDocument(),
      o: () => void openDocument(),
      s: () => void saveCurrent(false, event.shiftKey),
      f: () => editor?.showSearch(false),
      h: () => editor?.showSearch(true),
      "1": () => (mode = "edit"),
      "2": () => (mode = "split"),
      "3": () => (mode = "preview"),
      ",": () => (settingsOpen = !settingsOpen),
      p: () => event.shiftKey && (refreshToken += 1),
    };
    const action = actions[key];
    if (action) {
      event.preventDefault();
      action();
    }
  }

  async function pollExternalChanges() {
    if (
      !hasDocument ||
      !currentDocument.path ||
      currentDocument.savedModifiedMs === null ||
      modal !== "none"
    )
      return;
    try {
      const metadata = await getFileMetadata(currentDocument.path);
      if (!metadata.exists) {
        const oldPath = currentDocument.path;
        currentDocument.path = null;
        currentDocument.title = fileName(oldPath);
        currentDocument.dirty = true;
        notify("原文件已被移动或删除；请使用另存为", "error");
        return;
      }
      if (metadata.modifiedMs !== currentDocument.savedModifiedMs) {
        if (currentDocument.dirty) await prepareConflict(currentDocument.path);
        else {
          const path = currentDocument.path;
          await doOpen(path);
          notify("文件已被其他程序修改，内容已重新载入");
        }
      }
    } catch {
      // 短暂的文件系统错误留到下一轮检测，避免打断输入。
    }
  }

  onMount(() => {
    const cleanups: (() => void)[] = [];
    window.addEventListener("keydown", keyboard);
    cleanups.push(() => window.removeEventListener("keydown", keyboard));

    const interval = setInterval(() => void pollExternalChanges(), 2500);
    cleanups.push(() => clearInterval(interval));

    void (async () => {
      if (!runningInTauri) {
        settingsReady = true;
        return;
      }
      try {
        settings = { ...defaultSettings(), ...(await loadSettings()) };
        settingsReady = true;
        recovery = await loadRecovery();
        if (recovery) modal = "recovery";
        const startup = await getStartupFile();
        if (startup && !recovery) await doOpen(startup);
        if (/Macintosh|Mac OS X/i.test(navigator.userAgent)) await setupMenu();

        const appWindow = getCurrentWindow();
        cleanups.push(
          await appWindow.onCloseRequested(async (event) => {
            event.preventDefault();
            if (!currentDocument.dirty || !hasDocument) {
              await exitApplication();
              return;
            }
            await requestAction(async () => {
              await exitApplication();
            });
          }),
        );
        cleanups.push(
          await appWindow.onDragDropEvent((event) => {
            if (event.payload.type === "enter" || event.payload.type === "over")
              draggingFile = true;
            else if (event.payload.type === "leave") draggingFile = false;
            else if (event.payload.type === "drop") {
              draggingFile = false;
              const path = event.payload.paths.find((item) => /\.(md|markdown)$/i.test(item));
              if (path) void openDocument(path);
              else notify("拖入的文件不是 Markdown 文档", "error");
            }
          }),
        );
      } catch (error) {
        settingsReady = true;
        notify(`初始化失败：${String(error)}`, "error");
      }
    })();

    return () => {
      for (const cleanup of cleanups) cleanup();
      if (toastTimer) clearTimeout(toastTimer);
    };
  });

  $effect(() => {
    const theme = settings.theme;
    document.documentElement.dataset.theme = theme;
    if (runningInTauri) void getCurrentWindow().setTheme(theme === "system" ? null : theme);
  });

  $effect(() => {
    const title = `${currentDocument.dirty ? "● " : ""}${hasDocument ? currentDocument.title : "欢迎"} — MD Editor`;
    if (runningInTauri) void getCurrentWindow().setTitle(title);
  });

  $effect(() => {
    const snapshot: AppSettings = {
      theme: settings.theme,
      splitRatio: settings.splitRatio,
      syncScroll: settings.syncScroll,
      recentFiles: [...settings.recentFiles],
    };
    if (!settingsReady || !runningInTauri) return;
    const timer = setTimeout(() => void saveSettings(snapshot), 300);
    return () => clearTimeout(timer);
  });

  $effect(() => {
    const record: RecoveryRecord = {
      path: currentDocument.path,
      content: currentDocument.content,
      lineEnding: currentDocument.lineEnding,
      hasBom: currentDocument.hasBom,
      savedModifiedMs: currentDocument.savedModifiedMs,
      savedAtMs: Date.now(),
    };
    if (!settingsReady || !runningInTauri || !hasDocument || !currentDocument.dirty) return;
    const timer = setTimeout(() => void saveRecovery(record), 2000);
    return () => clearTimeout(timer);
  });
</script>

<svelte:head>
  <meta name="description" content="安静、专注、可靠的本地 Markdown 编辑器" />
</svelte:head>

<div class="app-shell" class:dragging={draggingFile}>
  {#if !hasDocument}
    <Welcome
      recentFiles={settings.recentFiles}
      onNew={newDocument}
      onOpen={() => openDocument()}
      onRecent={openDocument}
      onSettings={() => (settingsOpen = !settingsOpen)}
    />
  {:else}
    <Toolbar
      title={currentDocument.title}
      dirty={currentDocument.dirty}
      {mode}
      onNew={newDocument}
      onOpen={() => openDocument()}
      onSave={() => void saveCurrent()}
      onMode={(next) => (mode = next)}
      onSettings={() => (settingsOpen = !settingsOpen)}
    />

    <main
      class="workspace"
      class:edit-only={mode === "edit"}
      class:preview-only={mode === "preview"}
    >
      {#if mode !== "preview"}
        <section
          class="editor-pane"
          style:width={mode === "split" ? `${settings.splitRatio * 100}%` : "100%"}
        >
          <MarkdownEditor
            bind:this={editor}
            value={currentDocument.content}
            onChange={updateContent}
            onCursor={(nextLine, nextColumn) => {
              line = nextLine;
              column = nextColumn;
            }}
            onScrollLine={onEditorScroll}
          />
        </section>
      {/if}

      {#if mode === "split"}
        <button
          class="splitter"
          aria-label="调整编辑和预览宽度"
          title="拖动调整分栏宽度"
          onpointerdown={beginSplitDrag}
        ></button>
      {/if}

      {#if mode !== "edit"}
        <section class="preview-pane">
          <PreviewPane
            source={currentDocument.content}
            documentPath={currentDocument.path}
            theme={settings.theme}
            {refreshToken}
            requestedLine={previewRequestedLine}
            onStatus={(status) => (previewStatus = status)}
            onScrollLine={onPreviewScroll}
            onOpenMarkdown={openDocument}
            onNotify={notify}
          />
        </section>
      {/if}
    </main>

    <StatusBar
      {line}
      {column}
      {words}
      {bytes}
      lineEnding={currentDocument.lineEnding}
      syncScroll={settings.syncScroll}
      {previewStatus}
      onToggleLineEnding={toggleLineEnding}
      onToggleSync={() => (settings.syncScroll = !settings.syncScroll)}
      onRefresh={() => (refreshToken += 1)}
    />
  {/if}

  {#if settingsOpen}
    <div class="popover settings-popover">
      <div class="popover-heading">
        <strong>显示设置</strong><button aria-label="关闭" onclick={() => (settingsOpen = false)}
          ><Icon name="close" size={16} /></button
        >
      </div>
      <span class="field-label">外观</span>
      <div class="theme-options">
        <button class:active={settings.theme === "system"} onclick={() => setTheme("system")}
          >跟随系统</button
        >
        <button class:active={settings.theme === "light"} onclick={() => setTheme("light")}
          >浅色</button
        >
        <button class:active={settings.theme === "dark"} onclick={() => setTheme("dark")}
          >深色</button
        >
      </div>
      <label class="toggle-row"
        ><span><strong>同步滚动</strong><small>在编辑器与预览之间按内容块定位</small></span><input
          type="checkbox"
          bind:checked={settings.syncScroll}
        /></label
      >
    </div>
  {/if}

  {#if modal !== "none"}
    <div class="modal-backdrop" role="presentation">
      <div
        class="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
        tabindex="-1"
      >
        {#if modal === "unsaved"}
          <div class="modal-icon warning"><Icon name="warning" size={22} /></div>
          <h2 id="modal-title">保存对“{currentDocument.title}”的更改？</h2>
          <p>如果不保存，最近的更改将会丢失。</p>
          <div class="modal-actions">
            <button onclick={() => finishUnsaved("cancel")}>取消</button><button
              class="danger-quiet"
              onclick={() => finishUnsaved("discard")}>不保存</button
            ><button class="primary" onclick={() => finishUnsaved("save")}>保存</button>
          </div>
        {:else if modal === "recovery"}
          <div class="modal-icon"><Icon name="spark" size={23} /></div>
          <h2 id="modal-title">发现未保存的内容</h2>
          <p>MD Editor 上次可能没有正常关闭。恢复副本不会自动覆盖原文件。</p>
          <div class="modal-actions">
            <button onclick={discardDraft}>丢弃</button><button
              class="primary"
              onclick={restoreDraft}>恢复内容</button
            >
          </div>
        {:else if modal === "conflict"}
          <div class="modal-icon warning"><Icon name="warning" size={22} /></div>
          <h2 id="modal-title">文件已在其他位置被修改</h2>
          <p>磁盘版本与当前编辑内容不同。请选择要保留的版本。</p>
          <button class="diff-toggle" onclick={() => (showDiff = !showDiff)}
            >{showDiff ? "收起差异" : "查看差异"}</button
          >
          {#if showDiff}
            <div class="diff-view">
              <div class="diff-head"><span>当前编辑</span><span>磁盘版本</span></div>
              {#each buildDiffRows() as row (row.number)}
                <div class:changed={row.changed} class="diff-row">
                  <code>{row.number} | {row.local || " "}</code><code
                    >{row.number} | {row.external || " "}</code
                  >
                </div>
              {/each}
            </div>
          {/if}
          <div class="modal-actions">
            <button onclick={() => resolveConflict("keep")}>保留当前</button><button
              onclick={() => resolveConflict("reload")}>重新载入</button
            ><button class="primary" onclick={() => resolveConflict("overwrite")}>覆盖保存</button>
          </div>
        {/if}
      </div>
    </div>
  {/if}

  {#if toast}
    <div class:error={toast.tone === "error"} class="toast" role="status">{toast.message}</div>
  {/if}

  {#if draggingFile}<div class="drop-overlay">
      <Icon name="folder" size={28} /><strong>松开以打开 Markdown 文档</strong>
    </div>{/if}
</div>
