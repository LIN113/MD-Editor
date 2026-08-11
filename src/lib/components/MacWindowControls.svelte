<script lang="ts">
  import { getCurrentWindow } from "@tauri-apps/api/window";
  import { runningInTauri } from "$lib/native";

  async function run(action: "close" | "minimize" | "zoom") {
    if (!runningInTauri) return;
    const appWindow = getCurrentWindow();
    if (action === "close") await appWindow.close();
    else if (action === "minimize") await appWindow.minimize();
    else await appWindow.toggleMaximize();
  }
</script>

<div class="mac-window-controls" aria-label="窗口控制">
  <button
    class="traffic-light traffic-close"
    aria-label="关闭窗口"
    title="关闭"
    onclick={() => void run("close")}
  >
    <span aria-hidden="true"></span>
  </button>
  <button
    class="traffic-light traffic-minimize"
    aria-label="最小化窗口"
    title="最小化"
    onclick={() => void run("minimize")}
  >
    <span aria-hidden="true"></span>
  </button>
  <button
    class="traffic-light traffic-zoom"
    aria-label="缩放窗口"
    title="最大化/还原"
    onclick={() => void run("zoom")}
  >
    <span aria-hidden="true"></span>
  </button>
</div>
