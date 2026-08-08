# 域名、部署与外部服务

> 当前关系快照：2026-08-07。这里只记录 HAKUNE 项目特有的服务关系，不写通用部署教程。

## 1. 域名关系

域名注册在 **NameSilo**，DNS 由 **Cloudflare** 管理。

| 域名 | 角色 | 当前服务关系 |
| --- | --- | --- |
| `www.hknterminal.top` | 摄影公开站规范地址 | 主站，部署在 EdgeOne |
| `hknterminal.top` | 根域名 | 保持进入摄影主站；API CORS 同时允许根域与 `www` |
| `api.hknterminal.top` | 点赞 / 评论 API | Cloudflare Worker `hakune-social` Custom Domain |
| `nav.hknterminal.top` | 个人索引站 | 与摄影站分离的独立站点，使用单独的 EdgeOne 项目 |
| `updates.hknterminal.top` | 邮件发信域 | Resend 验证域，通知发件人使用 `notify@updates.hknterminal.top` |

摄影站代码里与域名直接相关的默认值主要集中在：

- `.env.example`
- `social-worker/wrangler.jsonc`
- `SOCIAL_SETUP.md`
- `EMAIL_NOTIFY_SETUP.md`
- About 页的索引站外链

---

## 2. DNS / 解析层的职责

Cloudflare DNS 负责把各子域交给对应服务。项目约定是：

```text
hknterminal.top / www.hknterminal.top
            │
            └── 摄影主站（EdgeOne）

nav.hknterminal.top
            │
            └── 索引站独立 EdgeOne 项目

api.hknterminal.top
            │
            └── Cloudflare Worker: hakune-social

updates.hknterminal.top
            │
            └── Resend 域名验证 / 邮件发送
```

### 主站与索引站

EdgeOne 会为项目生成平台侧目标域名，Cloudflare 中的 `www` / `nav` CNAME 应指向对应项目当前给出的目标。

**不在仓库里硬编码 EdgeOne 自动生成的 CNAME target**，因为重新创建项目后该值可能变化。要确认真实 target 时，以当前 Cloudflare DNS 和 EdgeOne 自定义域名页面为准。

摄影站的规范公开 URL 是：

```text
https://www.hknterminal.top
```

### `api.hknterminal.top`

这是 Cloudflare Worker 的 Custom Domain，对应：

```text
social-worker/wrangler.jsonc
name = hakune-social
```

前端默认 API：

```text
https://api.hknterminal.top
```

`.env.example` 中：

```text
VITE_SOCIAL_API_BASE=https://api.hknterminal.top
```

### `updates.hknterminal.top`

只用于互动通知邮件，不承载网页。

典型发件人：

```text
HAKUNE ARCHIVE <notify@updates.hknterminal.top>
```

Resend 要求的 DNS 验证记录由 Resend 控制台生成；这些 token/target 属于服务侧配置，不应复制成长期固定值写进代码。

---

## 3. 主站构建结构

Vite 的前端输出目录：

```text
dist/client/
```

`npm run build:web` 只执行 Vite 前端构建。

`npm run build` 还会继续执行：

```text
scripts/prepare-sites-build.mjs
```

它会准备：

```text
dist/server/index.js
  ← worker/index.js

dist/.openai/hosting.json
  ← .openai/hosting.json
```

`worker/index.js` 的职责很简单：请求静态资源时正常返回；遇到 HTML 404 时回退到 `index.html`，保证单页应用入口可用。

### `.openai/hosting.json` 注意

`prepare-sites-build.mjs` 明确把根目录 `.openai/hosting.json` 当作构建输入；但 `.gitignore` 当前又忽略了整个 `.openai/` 目录。

因此这是一处**项目级约束**：

- 如果使用 `npm run build` 的 Sites 打包流程，根目录必须存在 `.openai/hosting.json`；
- 如果只需要 EdgeOne 的纯前端产物，可使用 `npm run build:web`，核心产物是 `dist/client/`。

不要把 `dist/.openai/hosting.json` 当成源码，它只是构建产物。

---

## 4. 互动 Worker

配置文件：

```text
social-worker/wrangler.jsonc
```

当前 Worker：

```text
name: hakune-social
D1 binding: DB
database_name: hakune-social
custom domain: api.hknterminal.top
cron: * * * * *
```

当前允许来源包括：

```text
https://hknterminal.top
https://www.hknterminal.top
http://127.0.0.1:5173
http://localhost:5173
```

如果摄影站以后增加新的正式访问域名，除了 DNS，还要同步检查：

- `ALLOWED_ORIGINS`
- `TURNSTILE_HOSTNAMES`
- 主站 `VITE_SOCIAL_API_BASE`

D1 schema 由：

```text
social-worker/migrations/
```

维护，不要直接把数据库结构散落修改在 Worker 代码里。

---

## 5. 环境变量与 Secret

### 前端公开变量

```text
VITE_SOCIAL_API_BASE
VITE_TURNSTILE_SITE_KEY
```

这类 `VITE_*` 会进入浏览器构建产物，因此不能存真正的 Secret。

### Cloudflare Worker Secret

主要包括：

```text
ADMIN_TOKEN
VISITOR_SALT
TURNSTILE_SECRET_KEY
RESEND_API_KEY
EMAIL_NOTIFY_TO
EMAIL_NOTIFY_FROM
```

这些值不应出现在：

- `content/site.json`
- `.env.example`
- Git 仓库源码
- 前端 `VITE_*` 变量

`ADMIN_TOKEN` 在 Studio 互动管理中使用，浏览器侧只保存在当前会话的 `sessionStorage`。

邮件通知还有若干非敏感可调变量，例如：

```text
SITE_PUBLIC_URL
EMAIL_NOTIFY_TIME_ZONE
EMAIL_NOTIFY_BATCH_WINDOW_SECONDS
EMAIL_NOTIFY_BATCH_MAX_WAIT_SECONDS
EMAIL_NOTIFY_THUMBNAIL_BASE_URL
```

完整含义继续以 `EMAIL_NOTIFY_SETUP.md` 为准。

---

## 6. 外部服务分工

| 服务 | 项目中负责什么 |
| --- | --- |
| EdgeOne | 摄影公开站、个人索引站的静态站托管 |
| Cloudflare DNS | `hknterminal.top` 及子域名解析 |
| Cloudflare Workers | `api.hknterminal.top` 互动 API |
| Cloudflare D1 | 点赞、评论、限流、通知队列 |
| Cloudflare Turnstile | 可选的人机验证 |
| Resend | 点赞 / 评论汇总邮件 |
| NameSilo | 域名注册 |

项目目前**没有把照片迁移到 R2**；照片仍位于项目的 `public/photos/studio/` 中并随主站静态资源发布。

---

## 7. 域名变更时真正需要关注的位置

如果以后只更换摄影站域名，不需要全项目搜索所有字符串；优先检查：

```text
.env.example
social-worker/wrangler.jsonc
SOCIAL_SETUP.md
EMAIL_NOTIFY_SETUP.md
src/public/modules/about/       # 索引站等显式外链
```

以及外部平台：

```text
Cloudflare DNS
EdgeOne Custom Domain
Cloudflare Worker Custom Domain / CORS
Turnstile hostname
Resend sending domain
```

这就是当前项目域名和部署层的边界。
