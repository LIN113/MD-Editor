# MD Editor

一款安静、专注、可靠的本地 Markdown 编辑器。Windows 11 是首版主要测试环境，核心架构保持跨平台。

## 首版范围

首版严格围绕七项能力展开：

1. 快速打开、编辑并明确保存本地 `.md` / `.markdown` 文件
2. 编辑、分栏、预览三种模式与可拖动分栏
3. CommonMark、GFM、KaTeX、Mermaid 和常用代码高亮预览
4. 未保存草稿恢复与外部文件变更提醒
5. 最近文件和启动欢迎页
6. UTF-8、BOM 保留以及 LF/CRLF 显式切换
7. 跟随系统、浅色、深色三种外观

原始 HTML 不执行；远程图片默认阻止；Mermaid 使用 `securityLevel: "strict"`。首版仅正式发布 Windows x86_64 产物。

## 技术栈

- Tauri 2 + Rust：原生窗口、文件访问、原子保存、草稿与设置
- Svelte 5 + TypeScript：界面与状态编排
- CodeMirror 6：编辑器
- unified / remark / rehype：Markdown 管线
- KaTeX、Mermaid、Shiki：数学公式、图表和代码高亮

## 本地开发

需要 Node.js 20+、pnpm 11、Rust stable，以及 Windows 上的 Visual Studio C++ Build Tools 与 WebView2。

```powershell
pnpm install
pnpm tauri dev
```

质量检查：

```powershell
pnpm check
pnpm test
pnpm lint
cargo fmt --manifest-path src-tauri/Cargo.toml --check
cargo test --manifest-path src-tauri/Cargo.toml
```

构建 Windows 安装包：

```powershell
pnpm tauri build --target x86_64-pc-windows-msvc --bundles nsis
```

## 发布

推送 `v*` 标签会触发 GitHub Actions，生成：

- NSIS 普通安装包
- 便携 ZIP（解压即用）
- `SHA256SUMS.txt`

NSIS 安装包默认安装到 `MD_Editor` 目录，并会为 `.md` 和 `.markdown` 文档添加“使用 MD-Editor 打开”右键菜单项，卸载时自动移除；便携版不会修改系统右键菜单。

## 许可证

[MIT](LICENSE)
