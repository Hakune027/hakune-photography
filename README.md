# HAKUNE Photography

个人摄影作品站。项目由公开摄影站、本地 Studio 编辑器、互动 Worker 三部分组成；网站内容集中存放在 `content/site.json`。

> 文档更新时间：2026-09-30

## 项目组成

| 部分 | 作用 | 主要位置 |
| --- | --- | --- |
| 公开站 | 首页、画集、全部照片、关于页、灯箱、点赞评论 | `src/public/`、`src/App.jsx` |
| Studio | 本地内容编辑、照片导入、EXIF、画集/章节编排、互动管理 | `src/studio/`、`src/Studio.jsx` |
| 内容数据 | 网站文案、主题、照片记录、画集、章节及排序 | `content/site.json` |
| 照片资源 | Studio 导入后的 WebP 正图和缩略图 | `public/photos/studio/` |
| 互动后端 | 点赞、评论、审核、D1、邮件通知 | `social-worker/` |
| 静态站构建辅助 | SPA fallback / Sites 打包 | `worker/`、`scripts/prepare-sites-build.mjs` |

## 核心关系

```text
content/site.json
      │
      ├──────────────► 公开摄影站
      │                    │
      │                    └── 点赞 / 评论 ──► api.hknterminal.top
      │                                          │
      │                                          └── Cloudflare Worker + D1
      │                                                     │
      │                                                     └── Resend 邮件通知
      │
      └◄────────────── Studio 本地编辑器
                         │
                         └── 导入照片 ──► public/photos/studio/
```

`content/site.json` 是公开内容的单一数据源。Studio 修改的是这份数据，而不是维护另一套独立数据库。

## 主要目录

```text
content/                 网站内容数据
public/photos/studio/    正式照片与缩略图
src/public/              公开站页面与交互
src/studio/              Studio 编辑器
src/shared/              公开站与 Studio 共用逻辑
src/styles/              公开站拆分样式
src/studio-styles/       Studio 拆分样式
social-worker/           点赞 / 评论 / D1 / 邮件后端
worker/                  静态站 fallback Worker
scripts/                 构建和资源处理脚本
tests/                   内容、模块、Worker 等自动检查
```

更具体的文件职责和数据流见 [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)。

## 域名与服务

当前项目使用的主要域名：

| 地址 | 用途 |
| --- | --- |
| `www.hknterminal.top` | 摄影公开站的规范地址 |
| `hknterminal.top` | 根域名，保持进入摄影主站 |
| `api.hknterminal.top` | 点赞 / 评论 API，Cloudflare Worker |
| `nav.hknterminal.top` | 独立的个人索引站 |
| `updates.hknterminal.top` | Resend 邮件发信域 |

详细关系见 [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md)。

## 内容与代码的几个关键约定

- `content/site.json` 是网站内容的唯一来源。
- Studio 只允许在 Vite 开发环境、本机回环地址下写入文件；正式站的 `/studio` 不提供编辑功能。
- Studio 导入图片后写入 `public/photos/studio/<id>.webp`，缩略图写入 `public/photos/studio/thumbs/<id>.webp`。
- 照片内部 `id` 与公开页面显示的照片编号是两套概念；公开编号保存在照片的 `publicNumber` 中，删除照片不会让后续编号整体前移，新照片会优先补最低空号。
- 画集中的 `photoIds` 由封面与章节照片同步得到，保存前由 `src/content-model.js` 校验。
- 点赞评论不写入 `site.json`，而是由 `api.hknterminal.top` 对应的 Cloudflare Worker 写入 D1。
- API Key、管理 Token、Resend Key、Turnstile Secret 等只放部署平台 Secret，不写入仓库。

## 现有专项文档

- [`AGENTS.md`](AGENTS.md)：当前视觉、交互和数据结构约束，给后续开发/AI 修改代码时使用。
- [`SOCIAL_SETUP.md`](SOCIAL_SETUP.md)：点赞评论 Worker 与 D1 的专项配置。
- [`EMAIL_NOTIFY_SETUP.md`](EMAIL_NOTIFY_SETUP.md)：互动邮件通知和 Resend 的专项配置。
- [`design-qa.md`](design-qa.md)：视觉回归检查清单。

## 常用脚本含义

这里只记录项目脚本职责，不作为环境安装教程：

| 命令 | 作用 |
| --- | --- |
| `npm run dev` | 公开站开发服务器 |
| `npm run studio` | 本机 Studio 入口 |
| `npm run build:web` | 仅构建前端到 `dist/client/` |
| `npm run build` | 前端构建后继续准备 Sites Worker 包 |
| `npm run test` | 运行不依赖构建产物的全部自动检查 |
| `npm run test:package` | 在完成 `npm run build` 后检查 Sites 打包产物 |
| `npm run social:deploy` | 部署互动 Cloudflare Worker |
| `npm run social:migrate:remote` | 应用远程 D1 migration |
