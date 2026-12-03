# ImageSplice v2 计划蓝图（Blueprint）

本目录存放 ImageSplice Pro v2 的演进规划与架构蓝图：

- [`v2-plan.html`](./v2-plan.html)：完整的编辑级静态规划报告（可直接在浏览器打开查看，或通过 GitHub Pages 访问 `docs/blueprint/v2-plan.html`）。

## 架构摘要（Single-Repo Workspace）

```text
image_splice/
├── docs/blueprint/        # v2 规划与架构蓝图
├── packages/core/         # @image-splice/core：零依赖区间裁剪、坐标平移、接缝与工程序列化引擎
├── apps/web/              # @image-splice/web：纯静态 Studio 工作台源码（多页签、草稿箱、双语、导出）
├── scripts/               # 零外部依赖的静态构建与语法校验脚本（生成 dist/）
├── tests/e2e/             # 无头 Chromium 端到端验证脚本
└── index.html             # v1 基础画布引擎源码（构建时与 v2 工作台组合输出至 dist/index.html）
```
