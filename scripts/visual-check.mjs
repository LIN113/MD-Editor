import { chromium } from "playwright-core";
import { join } from "node:path";

const url = process.env.MD_EDITOR_URL ?? "http://127.0.0.1:1420";
const output = process.env.MD_EDITOR_SCREENSHOTS ?? process.cwd();
const executablePath =
  process.env.MD_EDITOR_BROWSER ??
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const viewport = {
  width: Number(process.env.MD_EDITOR_VIEWPORT_WIDTH ?? 1365),
  height: Number(process.env.MD_EDITOR_VIEWPORT_HEIGHT ?? 768),
};

const errors = [];
const browser = await chromium.launch({ executablePath, headless: true });
const page = await browser.newPage({
  viewport,
  deviceScaleFactor: 1,
});

page.on("console", (message) => {
  if (message.type() === "error") errors.push(message.text());
});
page.on("pageerror", (error) => errors.push(error.stack ?? error.message));

await page.goto(url, { waitUntil: "networkidle" });
await page.screenshot({ path: join(output, "md-editor-welcome.png"), fullPage: true });
const welcome = await page.getByText("从一句话开始。").isVisible();
await page.getByRole("button", { name: "显示设置" }).click();
const settingsVisible = await page.getByText("显示设置").last().isVisible();
await page.screenshot({ path: join(output, "md-editor-settings.png"), fullPage: true });
await page.getByRole("button", { name: "深色" }).click();
await page.screenshot({ path: join(output, "md-editor-welcome-dark.png"), fullPage: true });
await page.getByRole("button", { name: "浅色" }).click();
await page.getByRole("button", { name: "关闭", exact: true }).click();

await page.getByRole("button", { name: /新建文档/ }).click();
await page.waitForTimeout(1800);
await page.screenshot({ path: join(output, "md-editor-workspace.png"), fullPage: true });

const modes = await page.locator(".segmented button").allTextContents();
await page.locator(".cm-content").click();
await page.keyboard.insertText(
  "# Preview check\n\nWorker output is visible. Inline math: $E = mc^2$.\n\n$$\n\\int_0^1 x^2 dx\n$$",
);
await page.getByRole("button", { name: "分栏模式" }).click();
await page.waitForTimeout(2500);
const previewHeading = await page
  .locator(".markdown-body h1")
  .textContent({ timeout: 5000 })
  .catch(() => null);
const mathCount = await page.locator(".markdown-body .katex").count();
const previewStatus = await page
  .locator(".status-actions button:last-child")
  .textContent({ timeout: 5000 })
  .catch(() => null);
await page.screenshot({ path: join(output, "md-editor-preview.png"), fullPage: true });
const dimensions = await page.evaluate(() => ({
  width: document.documentElement.scrollWidth,
  viewportWidth: innerWidth,
  height: document.documentElement.scrollHeight,
  viewportHeight: innerHeight,
}));
const runtime = await page.evaluate(() => ({
  isTauri: Boolean(globalThis.isTauri),
  hasInternals: Boolean(globalThis.__TAURI_INTERNALS__),
  bodyText: document.body.innerText.slice(0, 300),
}));

await browser.close();
console.log(
  JSON.stringify(
    { welcome, settingsVisible, modes, previewHeading, mathCount, previewStatus, dimensions, runtime, errors },
    null,
    2,
  ),
);

if (
  !welcome ||
  !settingsVisible ||
  modes.length !== 3 ||
  previewHeading !== "Preview check" ||
  mathCount < 2 ||
  errors.length > 0 ||
  dimensions.width > dimensions.viewportWidth
) {
  process.exitCode = 1;
}
