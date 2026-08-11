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

## 版本依赖

| 依赖                            | 项目要求                                      | 当前锁定或验证版本                 |
| ------------------------------- | --------------------------------------------- | ---------------------------------- |
| 操作系统                        | Windows 10/11 x64                             | Windows 11                         |
| Node.js                         | `>= 22.13.0`                                  | 本地验证 `24.12.0`，CI 使用 `22.x` |
| pnpm                            | `11.x`                                        | `11.16.0`                          |
| Rust                            | stable，且支持 Rust 2024 Edition（`>= 1.85`） | 本地验证 `1.97.1`                  |
| Tauri CLI                       | `2.x`                                         | 锁定 `2.11.4`                      |
| Tauri Runtime                   | `2.x`                                         | 锁定 `2.11.5`                      |
| Visual Studio Build Tools       | 2022，安装“使用 C++ 的桌面开发”工作负载       | CI 使用 `windows-2022`             |
| Microsoft Edge WebView2 Runtime | Windows 10/11 最新稳定版                      | Windows 11 通常已预装              |

依赖的精确 JavaScript 与 Rust 包版本分别记录在 `pnpm-lock.yaml` 和
`src-tauri/Cargo.lock` 中。建议使用 Corepack 启用项目声明的 pnpm 版本：

```powershell
corepack enable
corepack prepare pnpm@11.16.0 --activate
rustup toolchain install stable
rustup target add x86_64-pc-windows-msvc
```

Windows 构建还需要 Visual Studio 2022 Build Tools。安装时勾选“使用 C++ 的桌面开发”，
并确保包含 MSVC v143 与 Windows 10/11 SDK。

## 本地开发

安装锁定依赖并启动 Tauri 开发窗口：

```powershell
pnpm install --frozen-lockfile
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

## 打包构建

项目当前正式构建目标为 Windows x86_64。首次构建前先安装依赖：

```powershell
pnpm install --frozen-lockfile
```

生成 release 可执行文件和 NSIS 安装包：

```powershell
pnpm tauri build --target x86_64-pc-windows-msvc --bundles nsis
```

构建完成后，主要产物位于：

- `src-tauri/target/x86_64-pc-windows-msvc/release/md-editor.exe`：可直接运行的程序
- `src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis/`：NSIS 安装包

安装包采用当前用户安装模式，默认安装到 `MD_Editor` 目录，并为 `.md` 和
`.markdown` 文件注册“使用 MD-Editor 打开”右键菜单。便携版只是 release
可执行文件的 ZIP 包，不修改文件关联或系统右键菜单。

如果只需验证前端静态产物，可执行：

```powershell
pnpm build
pnpm preview
```

前端静态构建不能替代 Tauri 打包；正式安装包必须使用 `pnpm tauri build` 生成。

## 自动发布

推送 `v*` 标签会触发 GitHub Actions。发布前需同步修改 `package.json`、
`src-tauri/Cargo.toml` 与 `src-tauri/tauri.conf.json` 中的版本号，然后创建并推送标签：

```powershell
git tag v0.1.3
git push origin v0.1.3
```

工作流会在 Windows Server 2022 上安装锁定依赖、运行 Tauri release 构建，并生成：

- NSIS 普通安装包
- 便携 ZIP（解压即用）
- `SHA256SUMS.txt`

以上文件会自动上传到对应标签的 GitHub Release。右键菜单会在卸载时自动移除。

## 许可证

[MIT](LICENSE)
