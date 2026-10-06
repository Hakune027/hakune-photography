# 互动后端配置

本文集中维护点赞评论、D1、管理密钥、Turnstile 和邮件通知的配置步骤。域名与托管关系见[部署](DEPLOYMENT.md)，接口和队列实现见[架构与实现](ARCHITECTURE.md#6-点赞--评论后端)。

所有 npm / Wrangler 命令从项目根目录运行。互动 Worker 独立部署，数据存于 D1；它不随公开前端打包。

## 点赞与评论配置

### 1. 登录 Wrangler

在项目根目录运行：

```bash
npx wrangler login
```

### 2. 创建 D1 数据库

```bash
npx wrangler d1 create hakune-social
```

把命令返回的 `database_id` 填入 `social-worker/wrangler.jsonc`。

### 3. 应用数据库迁移

```bash
npm run social:migrate:remote
```

本地测试数据库使用：

```bash
npm run social:migrate:local
```

### 4. 配置密钥

分别执行：

```bash
npx wrangler secret put ADMIN_TOKEN --config social-worker/wrangler.jsonc
npx wrangler secret put VISITOR_SALT --config social-worker/wrangler.jsonc
```

两项都应使用不同的长随机字符串。`ADMIN_TOKEN` 用于 Studio 的“互动管理”，`VISITOR_SALT` 用于匿名访客哈希。

若启用 Turnstile，再执行：

```bash
npx wrangler secret put TURNSTILE_SECRET_KEY --config social-worker/wrangler.jsonc
```

并把公开 Site Key 写入主站构建环境变量：

```text
VITE_TURNSTILE_SITE_KEY=你的公开SiteKey
```

Turnstile Secret Key 只能存入 Worker Secret，不能写入 GitHub 或前端环境变量。

### 5. 部署 Worker

```bash
npm run social:deploy
```

部署后，先访问 Wrangler 返回的 `workers.dev/health` 地址确认返回：

```json
{"ok":true,"service":"hakune-social"}
```

### 6. 绑定 `api.hknterminal.top`

在 Cloudflare Dashboard 中打开 Worker → Settings → Domains & Routes，添加自定义域名：

```text
api.hknterminal.top
```

主站 DNS 和托管方式不需要改变。

### 7. 配置主站构建变量

当前前端默认使用：

```text
https://api.hknterminal.top
```

也可以在主站部署平台设置：

```text
VITE_SOCIAL_API_BASE=https://api.hknterminal.top
```

若你的主站还会通过其他域名访问，请同步修改 `ALLOWED_ORIGINS` 和 Turnstile 允许的 hostname。

### 8. Studio 审核

本机运行：

```bash
npm run studio
```

进入左侧“互动管理”，填写：

- API：`https://api.hknterminal.top`
- 管理密钥：前面设置的 `ADMIN_TOKEN`

管理密钥只保存在当前浏览器的 `sessionStorage`，不会写入 `content/site.json`。

## 邮件通知配置

互动写入 D1 后不会立即逐条发信，而是先进入通知队列。Cloudflare Cron 每分钟检查一次队列：

- 默认在最后一次互动后的 5 分钟内继续合并。
- 安静 5 分钟后，只发送一封汇总邮件。
- 如果互动持续不断，最迟等待 15 分钟就会先发送当前批次，避免长时间收不到通知。
- 点赞按照片汇总；评论在同一封邮件内逐条展示。
- 同一访客重复提交同一点赞不会产生重复通知。
- 邮件失败时保留原批次，下次 Cron 使用相同幂等键重试。

### 1. 配置 Resend Secret

已配置过下面三个 Secret 的话无需重新设置：

```bash
npx wrangler secret put RESEND_API_KEY --config social-worker/wrangler.jsonc
npx wrangler secret put EMAIL_NOTIFY_TO --config social-worker/wrangler.jsonc
npx wrangler secret put EMAIL_NOTIFY_FROM --config social-worker/wrangler.jsonc
```

示例：

```text
EMAIL_NOTIFY_TO: 你的收件邮箱
EMAIL_NOTIFY_FROM: HAKUNE ARCHIVE <notify@updates.hknterminal.top>
```

### 2. 确认 Cron 配置

`social-worker/wrangler.jsonc` 已配置每分钟运行的 Cron。重新创建配置时保留：

```jsonc
"triggers": {
  "crons": ["* * * * *"]
},
```

### 3. 应用 D1 迁移

先执行：

```bash
npm run social:migrate:remote
```

这会创建 `email_notification_events` 通知队列表，不会删除已有点赞和评论。

### 4. 重新部署 Worker

```bash
npm run test:social
npm run social:deploy
```

不需要重新部署公开网页。

### 可选变量

可把这些字段加入 `social-worker/wrangler.jsonc` 的 `vars`：

```jsonc
"EMAIL_NOTIFY_LIKES": "true",
"EMAIL_NOTIFY_COMMENTS": "true",
"EMAIL_NOTIFY_TIME_ZONE": "Asia/Tokyo",
"SITE_PUBLIC_URL": "https://www.hknterminal.top",
"EMAIL_NOTIFY_BATCH_WINDOW_SECONDS": "300",
"EMAIL_NOTIFY_BATCH_MAX_WAIT_SECONDS": "900",
"EMAIL_NOTIFY_BATCH_MAX_EVENTS": "500",
"EMAIL_NOTIFY_COMMENT_PREVIEW_LIMIT": "40"
```

含义：

- `EMAIL_NOTIFY_BATCH_WINDOW_SECONDS`：最后一次互动后安静多久再发，默认 300 秒。
- `EMAIL_NOTIFY_BATCH_MAX_WAIT_SECONDS`：互动持续不断时，一批最多等待多久，默认 900 秒。
- `EMAIL_NOTIFY_BATCH_MAX_EVENTS`：一封邮件最多合并多少个事件，默认 500。
- `EMAIL_NOTIFY_COMMENT_PREVIEW_LIMIT`：邮件正文最多展开多少条评论，默认 40；更多评论只显示数量提示。

### 邮件中的照片缩略图

点赞和评论汇总邮件会显示对应照片的缩略图。默认地址规则是：

```text
https://www.hknterminal.top/photos/studio/thumbs/<照片ID>.webp
```

如果以后更换图片目录，可在 `social-worker/wrangler.jsonc` 的 `vars` 中配置：

```jsonc
"EMAIL_NOTIFY_THUMBNAIL_BASE_URL": "https://www.hknterminal.top/photos/studio/thumbs/"
```

该地址必须是外网可直接访问的绝对 HTTPS 地址，否则邮件客户端无法加载图片。评论邮件会同时显示评论者昵称、公开状态和完整评论内容。

### 发送前取消互动

通知事件保存对应的点赞访客或评论 ID：

- 点赞在汇总邮件发送前被取消时，待发送的点赞通知会立即删除。
- 评论在汇总邮件发送前被访客本人或 Studio 管理员删除时，待发送的评论通知会立即删除。
- Cron 真正发送前还会再次检查点赞或评论是否仍存在，避免并发情况下发送已经撤销的互动。

部署前通过迁移命令应用全部待执行迁移，其中包括 `0003_notification_cancellation.sql`。

## 验收

- 部署后访问 API 的 `/health`，确认返回 `{"ok":true,"service":"hakune-social"}`。
- 在公开站测试点赞、取消点赞、读取和提交评论，再到 Studio 测试审核、隐藏和删除；检查管理密钥只在当前会话保存。
- 启用 Turnstile 时检查允许的 hostname 与当前主站一致。
- 邮件配置变更先运行 `npm run test:social`；检查 Cron 按配置执行、队列合并和失败重试，以及发送前撤销的互动不进入邮件。
- 修改数据库结构后确认待执行迁移已应用；邮件照片缩略图地址须能从外网访问。
