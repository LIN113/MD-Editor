<script lang="ts">
  import Icon from "./Icon.svelte";
  import type { LineEnding } from "$lib/types";

  let {
    line,
    column,
    words,
    bytes,
    lineEnding,
    syncScroll,
    previewStatus,
    onToggleLineEnding,
    onToggleSync,
    onRefresh,
  } = $props<{
    line: number;
    column: number;
    words: number;
    bytes: string;
    lineEnding: LineEnding;
    syncScroll: boolean;
    previewStatus: string;
    onToggleLineEnding: () => void;
    onToggleSync: () => void;
    onRefresh: () => void;
  }>();
</script>

<footer class="statusbar">
  <div class="status-group">
    <span>行 {line}，列 {column}</span>
    <span>{words} 字</span>
    <span>{bytes}</span>
  </div>
  <div class="status-group status-actions">
    <span>UTF-8</span>
    <button title="切换换行格式；保存时写入磁盘" onclick={onToggleLineEnding}>{lineEnding}</button>
    <button class:active={syncScroll} title="同步滚动" onclick={onToggleSync}><Icon name="sync" size={14} />同步</button>
    <button title="刷新预览 · Ctrl+Shift+P" onclick={onRefresh}><Icon name="refresh" size={14} />{previewStatus}</button>
  </div>
</footer>
