<script lang="ts">
  import Icon from "./Icon.svelte";
  import MacWindowControls from "./MacWindowControls.svelte";
  import type { ViewMode } from "$lib/types";

  let { title, dirty, mode, onNew, onOpen, onSave, onMode, onSettings } = $props<{
    title: string;
    dirty: boolean;
    mode: ViewMode;
    onNew: () => void;
    onOpen: () => void;
    onSave: () => void;
    onMode: (mode: ViewMode) => void;
    onSettings: () => void;
  }>();
</script>

<header class="toolbar" data-tauri-drag-region>
  <div class="toolbar-leading" data-tauri-drag-region>
    <MacWindowControls />
    <div
      class="document-identity"
      data-tauri-drag-region
      title={dirty ? `${title}（未保存）` : title}
    >
      <span class:dirty class="document-mark"><Icon name="file" size={15} /></span>
      <span class="document-title" data-tauri-drag-region>{title}</span>
      {#if dirty}<span class="dirty-dot" aria-label="有未保存的更改"></span>{/if}
    </div>
  </div>

  <div class="segmented" role="radiogroup" aria-label="视图模式">
    <button
      class:active={mode === "edit"}
      aria-label="编辑模式"
      title="编辑 · Ctrl+1"
      onclick={() => onMode("edit")}
    >
      <Icon name="edit" size={16} /><span>编辑</span>
    </button>
    <button
      class:active={mode === "split"}
      aria-label="分栏模式"
      title="分栏 · Ctrl+2"
      onclick={() => onMode("split")}
    >
      <Icon name="split" size={16} /><span>分栏</span>
    </button>
    <button
      class:active={mode === "preview"}
      aria-label="预览模式"
      title="预览 · Ctrl+3"
      onclick={() => onMode("preview")}
    >
      <Icon name="eye" size={16} /><span>预览</span>
    </button>
  </div>

  <div class="toolbar-actions">
    <button class="icon-button" title="新建 · Ctrl+N" aria-label="新建" onclick={onNew}
      ><Icon name="file" /></button
    >
    <button class="icon-button" title="打开 · Ctrl+O" aria-label="打开" onclick={onOpen}
      ><Icon name="folder" /></button
    >
    <button class="primary-button" title="保存 · Ctrl+S" onclick={onSave}
      ><Icon name="save" size={17} /><span>保存</span></button
    >
    <button class="icon-button" title="设置 · Ctrl+," aria-label="设置" onclick={onSettings}
      ><Icon name="settings" /></button
    >
  </div>
</header>
