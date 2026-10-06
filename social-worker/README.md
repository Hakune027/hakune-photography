# HAKUNE 互动 Worker

独立的 Cloudflare 后端，负责点赞、评论、审核、限流和邮件通知；使用 D1 保存数据，不随公开前端打包。

- [配置与部署步骤](../docs/SOCIAL.md)：D1、Secret、Turnstile、Studio 管理和 Resend 邮件。
- [域名与部署边界](../docs/DEPLOYMENT.md)：主站、API 与外部服务关系。
- [实现职责](../docs/ARCHITECTURE.md#6-点赞--评论后端)：接口、数据与邮件队列。
- [验证命令](../docs/QA.md#自动检查)。

所有 npm / Wrangler 命令从项目根目录运行。详细配置只维护在 `docs/SOCIAL.md`。
