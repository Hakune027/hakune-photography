# HAKUNE 点赞与评论 Worker

该 Worker 是独立后端，主网站仍可继续由现有平台从 GitHub 私人仓库构建。它提供：

- 匿名点赞与取消点赞
- 公开评论读取
- 评论提交与默认待审核
- Studio 评论审核、隐藏和删除
- D1 限流记录
- 可选 Cloudflare Turnstile 服务端验证
- 不保存原始 IP；数据库只保存加盐哈希

## 1. 安装 Wrangler 并登录

在项目根目录运行：

```bash
npx wrangler login
```

## 2. 创建 D1 数据库

```bash
npx wrangler d1 create hakune-social
```

把命令返回的 `database_id` 填入 `social-worker/wrangler.jsonc`。

## 3. 应用数据库迁移

```bash
npm run social:migrate:remote
```

本地测试数据库使用：

```bash
npm run social:migrate:local
```

## 4. 配置密钥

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

## 5. 部署 Worker

```bash
npm run social:deploy
```

部署后，先访问 Wrangler 返回的 `workers.dev/health` 地址确认返回：

```json
{"ok":true,"service":"hakune-social"}
```

## 6. 绑定 `api.hknterminal.top`

在 Cloudflare Dashboard 中打开 Worker → Settings → Domains & Routes，添加自定义域名：

```text
api.hknterminal.top
```

主站 DNS 和托管方式不需要改变。

## 7. 配置主站构建变量

当前前端默认使用：

```text
https://api.hknterminal.top
```

也可以在主站部署平台设置：

```text
VITE_SOCIAL_API_BASE=https://api.hknterminal.top
```

若你的主站还会通过其他域名访问，请同步修改 `ALLOWED_ORIGINS` 和 Turnstile 允许的 hostname。

## 8. Studio 审核

本机运行：

```bash
npm run studio
```

进入左侧“互动管理”，填写：

- API：`https://api.hknterminal.top`
- 管理密钥：前面设置的 `ADMIN_TOKEN`

管理密钥只保存在当前浏览器的 `sessionStorage`，不会写入 `content/site.json`。
