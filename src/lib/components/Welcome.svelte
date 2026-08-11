<script lang="ts">
  import Icon from "./Icon.svelte";
  import MacWindowControls from "./MacWindowControls.svelte";
  import { fileName } from "$lib/document";

  let { recentFiles, onNew, onOpen, onRecent, onSettings } = $props<{
    recentFiles: string[];
    onNew: () => void;
    onOpen: () => void;
    onRecent: (path: string) => void;
    onSettings: () => void;
  }>();
</script>

<main class="welcome-shell">
  <header class="welcome-chrome" data-tauri-drag-region aria-label="MD Editor">
    <MacWindowControls />
    <div class="brand-lockup" data-tauri-drag-region>
      <span class="brand-lockup-mark">#</span><strong data-tauri-drag-region>MD Editor</strong>
    </div>
    <button
      class="welcome-settings"
      aria-label="显示设置"
      title="显示设置 · Ctrl+,"
      onclick={onSettings}
    >
      <Icon name="settings" size={17} />
    </button>
  </header>

  <div class="ambient-orb ambient-orb-one" aria-hidden="true"></div>
  <div class="ambient-orb ambient-orb-two" aria-hidden="true"></div>

  <section class="welcome-card">
    <div class="brand-mark"><span>#</span><i></i></div>
    <p class="eyebrow">MD EDITOR</p>
    <h1>从一句话开始。</h1>
    <p class="welcome-copy">本地、克制、可靠。专注于 Markdown 本身，其余交给编辑器。</p>

    <div class="welcome-actions">
      <button class="welcome-primary" onclick={onNew}><Icon name="file" />新建文档</button>
      <button class="welcome-secondary" onclick={onOpen}><Icon name="folder" />打开文档</button>
    </div>

    <div class="recent-section">
      <div class="recent-heading">
        <span><Icon name="clock" size={15} />最近文件</span>
        {#if recentFiles.length}<small>{recentFiles.length} 个</small>{/if}
      </div>
      {#if recentFiles.length}
        <div class="recent-list">
          {#each recentFiles.slice(0, 5) as path (path)}
            <button onclick={() => onRecent(path)} title={path}>
              <span class="recent-icon"><Icon name="file" size={16} /></span>
              <span class="recent-meta"><strong>{fileName(path)}</strong><small>{path}</small></span
              >
              <span class="recent-open">打开</span>
            </button>
          {/each}
        </div>
      {:else}
        <div class="recent-empty">
          <span class="recent-icon"><Icon name="file" size={16} /></span>
          <span><strong>尚无最近文件</strong><small>打开的 Markdown 文档会出现在这里</small></span>
        </div>
      {/if}
    </div>
  </section>
</main>
