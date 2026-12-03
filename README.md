# ImageSplice Pro v2 | 纯前端长图剪接与多页签标注工作台

[![License](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)

> **100% 浏览器本地处理，图片绝不上传服务器** · Pure-static HTML5 Canvas studio workbench for splicing long screenshots, buffering multiple images in tabs, and keeping vector annotations aligned automatically.

- **在线使用 / Live Demo**：https://winse.github.io/image_splice/
- **v2 计划蓝图 / v2 Blueprint**：[`docs/blueprint/v2-plan.html`](docs/blueprint/v2-plan.html)（说明见 [`docs/blueprint/README.md`](docs/blueprint/README.md)）

## v2 核心升级亮点

- **现代全屏 Studio 工作台**：52px 精简应用顶栏 + 左侧 58px 矢量 SVG 图标工具栏 + 全屏点阵画布舞台 + 底部悬浮状态胶囊。
- **多页签缓冲编辑**：画布上方内置页签栏，支持 `+ 新建页签`、双击重命名、尺寸徽标、一键关闭，每个页签独立隔离主图、贴图、标注、接缝模式与 30 步撤销/重做栈。
- **进出闭环与体验破冰**：支持一键复制 PNG 到剪贴板（`Ctrl/Cmd + C`）、拖拽文件或点击导入、内置示例长图、PNG/WebP/JPEG 质量与体积实时估算、长图自动分页打印 / 导出 PDF。
- **可选接缝样式**：垂直与横向区间删除接续均支持 **自适应细线 / 无缝 / 撕裂锯齿 / 虚线折叠** 四种接缝模式。
- **本地留存与双语**：可折叠左侧 **IndexedDB 本地草稿箱**、`.isplice.json` 工程文件导入导出、`中文 | EN` 静态双语切换。

## 单仓库 Workspace 结构

```text
image_splice/
├── docs/blueprint/        # v2 改进详细计划蓝图
├── packages/core/         # @image-splice/core：零依赖区间算法、坐标变换、接缝渲染与工程校验
├── apps/web/              # @image-splice/web：现代 Studio 工作台源码（多页签、草稿箱、双语、样式）
├── scripts/               # 零外部依赖构建与语法校验脚本（生成 dist/）
├── tests/e2e/             # 无头 Chromium 13 项端到端自动化验证脚本
└── index.html             # v1 基础画布引擎（由 npm run build 组合输出 dist/index.html）
```

## 本地开发与验证（零外部依赖）

需要 Node.js 18+，无需 `npm install` 即可直接测试与构建：

```bash
npm run verify
```

### 企业内网一行部署

```bash
npm run build && python3 -m http.server 8080 --directory dist
```
