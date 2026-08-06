# 点赞 / 评论合并邮件通知配置

互动写入 D1 后不会立即逐条发信，而是先进入通知队列。Cloudflare Cron 每分钟检查一次队列：

- 默认在最后一次互动后的 5 分钟内继续合并。
- 安静 5 分钟后，只发送一封汇总邮件。
- 如果互动持续不断，最迟等待 15 分钟就会先发送当前批次，避免长时间收不到通知。
- 点赞按照片汇总；评论在同一封邮件内逐条展示。
- 同一访客重复提交同一点赞不会产生重复通知。
- 邮件失败时保留原批次，下次 Cron 使用相同幂等键重试。

## 1. 保留原有 Resend Secret

已配置过下面三个 Secret 的话无需重新设置：

```bash
npx wrangler secret put RESEND_API_KEY --config social-worker/wrangler.jsonc
npx wrangler secret put EMAIL_NOTIFY_TO --config social-worker/wrangler.jsonc
npx wrangler secret put EMAIL_NOTIFY_FROM --config social-worker/wrangler.jsonc
```

示例：

```text
EMAIL_NOTIFY_TO: 2228055359@qq.com
EMAIL_NOTIFY_FROM: HAKUNE ARCHIVE <notify@updates.hknterminal.top>
```

## 2. 给现有 wrangler.jsonc 增加 Cron

在 `social-worker/wrangler.jsonc` 的顶层加入：

```jsonc
"triggers": {
  "crons": ["* * * * *"]
},
```

例如放在 `vars` 前面：

```jsonc
{
  "name": "hakune-social",
  "main": "src/index.js",
  "compatibility_date": "2026-08-01",
  "workers_dev": true,
  "preview_urls": true,
  "triggers": {
    "crons": ["* * * * *"]
  },
  "vars": {
    // 保留你原来的配置
  }
}
```

不要用上面的示例覆盖你现有的数据库 ID、域名和变量，只添加 `triggers` 字段。

## 3. 应用新的 D1 迁移

先执行：

```bash
npm run social:migrate:remote
```

这会创建 `email_notification_events` 通知队列表，不会删除已有点赞和评论。

## 4. 重新部署 Worker

```bash
npm run social:deploy
```

不需要重新部署公开网页。

## 可选变量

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

## 推荐顺序

```bash
npm run social:migrate:remote
npm run test:social
npm run social:deploy
```

## 邮件中的照片缩略图

点赞和评论汇总邮件会显示对应照片的缩略图。默认地址规则是：

```text
https://www.hknterminal.top/photos/studio/thumbs/<照片ID>.webp
```

如果以后更换图片目录，可在 `social-worker/wrangler.jsonc` 的 `vars` 中配置：

```jsonc
"EMAIL_NOTIFY_THUMBNAIL_BASE_URL": "https://www.hknterminal.top/photos/studio/thumbs/"
```

该地址必须是外网可直接访问的绝对 HTTPS 地址，否则邮件客户端无法加载图片。评论邮件会同时显示评论者昵称、公开状态和完整评论内容。

## 发送前取消互动

新版本会给通知事件保存对应的点赞访客或评论 ID：

- 点赞在汇总邮件发送前被取消时，待发送的点赞通知会立即删除。
- 评论在汇总邮件发送前被访客本人或 Studio 管理员删除时，待发送的评论通知会立即删除。
- Cron 真正发送前还会再次检查点赞或评论是否仍存在，避免并发情况下发送已经撤销的互动。

部署前需要执行 `0003_notification_cancellation.sql` 迁移。
