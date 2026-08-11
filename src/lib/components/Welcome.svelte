<script lang="ts">
  import Icon from "./Icon.svelte";
  import { fileName } from "$lib/document";

  let { recentFiles, onNew, onOpen, onRecent } = $props<{
    recentFiles: string[];
    onNew: () => void;
    onOpen: () => void;
    onRecent: (path: string) => void;
  }>();
</script>

<main class="welcome-shell">
  <section class="welcome-card">
    <div class="brand-mark"><span>#</span><i></i></div>
    <p class="eyebrow">MD EDITOR</p>
    <h1>从一句话开始。</h1>
    <p class="welcome-copy">本地、克制、可靠。专注于 Markdown 本身，其余交给编辑器。</p>

    <div class="welcome-actions">
      <button class="welcome-primary" onclick={onNew}><Icon name="file" />新建文档</button>
      <button class="welcome-secondary" onclick={onOpen}><Icon name="folder" />打开文档</button>
    </div>

    {#if recentFiles.length}
      <div class="recent-section">
        <div class="recent-heading"><Icon name="clock" size={15} /><span>最近文件</span></div>
        <div class="recent-list">
          {#each recentFiles as path (path)}
            <button onclick={() => onRecent(path)} title={path}>
              <span class="recent-icon"><Icon name="file" size={16} /></span>
              <span><strong>{fileName(path)}</strong><small>{path}</small></span>
            </button>
          {/each}
        </div>
      </div>
    {/if}
  </section>
</main>
