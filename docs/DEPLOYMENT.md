# 域名与部署

本文维护域名、托管边界和构建产物。互动后端的配置步骤、Secret 和邮件变量统一见[互动后端配置](SOCIAL.md)；代码内部职责见[架构与实现](ARCHITECTURE.md)。

> 外部服务关系沿用 2026-08-07 的项目记录；文档整理不代表重新核验了平台控制台配置。

## 域名与外部服务

域名注册在 NameSilo，DNS 由 Cloudflare 管理。

| 域名 | 服务与用途 |
| --- | --- |
| `www.hknterminal.top` | EdgeOne 摄影公开站规范地址 |
| `hknterminal.top` | 根域名，进入摄影主站；互动 API 同时允许根域与 `www` |
| `api.hknterminal.top` | Cloudflare Worker `hakune-social` 的 Custom Domain，提供点赞评论 API |
| `nav.hknterminal.top` | 独立个人索引站，使用单独的 EdgeOne 项目 |
| `updates.hknterminal.top` | Resend 验证的发信域，只用于互动通知邮件 |

- EdgeOne 托管摄影站和索引站的静态前端。
- Cloudflare Workers 执行互动 API、审核和通知任务；D1 保存点赞、评论、限流和通知队列；Turnstile 提供可选验证。
- Resend 发送互动汇总邮件。
- 照片仍位于 `public/photos/studio/`，随主站静态资源发布，未迁移到 R2。

### DNS 配置边界

`www` / `nav` CNAME 应指向对应 EdgeOne 项目当前提供的目标，不在仓库硬编码平台自动生成的 target。真实值以 Cloudflare DNS 和 EdgeOne 自定义域名页面为准。

`api.hknterminal.top` 使用 Worker Custom Domain；绑定步骤见[后端配置](SOCIAL.md#点赞与评论配置)。Resend 的 DNS 验证记录由控制台生成，不把验证 token/target 写成长期固定源码值。

## EdgeOne 前端构建

正常前端交付使用：

```bash
npm run build:web
```

发布完整的 `dist/client/`：

```text
dist/client/index.html
dist/client/assets/       Vite 生成的 JS、CSS、字体、带哈希的快门 MP3
dist/client/assets/media/ 内容哈希命名的正图、缩略图及各尺寸预览
dist/client/photo-thumbnails.json  互动邮件使用的照片 ID 与缩略图路径索引
dist/client/audio/        原音频和原封面
```

构建机使用 Node.js 20.9+，安装开发依赖和当前平台的可选依赖，供 `sharp` 使用。根目录 `edgeone.json` 仅对 `/assets/media/*` 设置一年不可变缓存。构建跳过 `public/photos/studio/` 中网站生成的 WebP 正图与缩略图，公开页面使用哈希文件。原照片直链和旧邮件中的图片地址不再维护。保留 `/audio/` 与音乐盒模板。不要将长期缓存规则扩大到缩略图索引、HTML 或其他入口文件。

首次切换时，发布前端并检查 `/photo-thumbnails.json` 后，单独部署新版互动 Worker，见[邮件缩略图配置](SOCIAL.md#邮件中的照片缩略图)。以后换图只需发布前端。

Studio 保存的网站内容和音量设置、更换的快门素材都随前端构建发布。前端变更无需因此部署互动 Worker、应用 D1 migration 或增加 Secret。互动后端变更单独发布，见[后端配置](SOCIAL.md)。

`/studio` 的写 API 仅存在于本地 Vite 开发环境；生产构建不提供公开 CMS。公开页面使用 hash 路由。

## 可选 Sites 打包

此路径独立于正常 EdgeOne 交付：

```bash
npm run build
npm run test:package
```

`npm run build` 在 Vite 构建后执行 `scripts/prepare-sites-build.mjs`，另行准备：

```text
dist/server/index.js       从 worker/index.js 复制
dist/.openai/hosting.json  从根目录 .openai/hosting.json 复制
```

`worker/index.js` 返回静态资源，并在 HTML 404 时回退到 `index.html`。它与 `social-worker/` 是两个独立用途的 Worker。

根目录 `.openai/hosting.json` 是 Sites 打包输入，当前被 `.gitignore` 忽略，使用此流程时需自行保留该文件。EdgeOne 的 `npm run build:web` 不要求它存在。`dist/.openai/hosting.json` 是构建产物。

## 配置归属

| 配置 | 维护位置 |
| --- | --- |
| 前端公开 API 地址与 Turnstile Site Key | `.env.example`、前端构建平台；步骤见[互动后端配置](SOCIAL.md#点赞与评论配置) |
| Worker、D1、CORS、Turnstile hostname、Cron | `social-worker/wrangler.jsonc` |
| D1 schema | `social-worker/migrations/` |
| 管理与匿名访客 Secret | Cloudflare Worker Secret；步骤见[互动后端配置](SOCIAL.md#点赞与评论配置) |
| Resend、收发件人、邮件合并参数 | Worker Secret / `vars`；步骤见[邮件通知配置](SOCIAL.md#邮件通知配置) |

`VITE_*` 会进入前端产物，只能放公开配置。真正的 Secret 不得写入 `site.json`、`.env.example`、Git 源码或前端构建变量。

## 更换域名时的检查位置

仓库中检查：

```text
.env.example
social-worker/wrangler.jsonc
src/public/modules/about/   索引站等显式外链
docs/DEPLOYMENT.md          域名与服务关系
docs/SOCIAL.md              API、发信域和邮件图片地址的配置示例
```

同时检查 Cloudflare DNS、EdgeOne Custom Domain、Worker Custom Domain / CORS、Turnstile hostname 和 Resend sending domain。
