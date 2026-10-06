# HAKUNE Photography

个人摄影作品站，由公开摄影站、本地 Studio 编辑器和独立互动 Worker 组成。网站内容集中存放在 `content/site.json`；点赞、评论和邮件队列存放在 Cloudflare D1。

## 文档入口

| 你要了解什么 | 查看哪份文档 |
| --- | --- |
| 修改项目必须遵守的约束 | [AGENTS.md](AGENTS.md) |
| 代码职责、内容模型、Studio 保存、公开编号、音效逻辑 | [架构与实现](docs/ARCHITECTURE.md) |
| 域名、外部服务、EdgeOne 前端构建、可选 Sites 打包 | [部署](docs/DEPLOYMENT.md) |
| 点赞评论、D1、管理密钥、Turnstile、Resend 邮件配置 | [互动后端配置](docs/SOCIAL.md) |
| 自动检查选择、视觉与交互回归验收 | [验收清单](docs/QA.md) |

完整说明只在对应文档维护。README 保留入口和常用命令；AGENTS 保留开发约束；验收清单记录检查方法，不重复维护实现说明。

## 主要目录

```text
content/                 网站内容数据
public/photos/studio/    网站生成的 WebP 正图与缩略图
src/public/              公开站页面、音效与快门素材
src/studio/              本地 Studio 编辑器
src/shared/              公开站与 Studio 共用逻辑
src/styles/              公开站拆分样式
src/studio-styles/       Studio 拆分样式
social-worker/           点赞、评论、D1、邮件后端
worker/                  可选 Sites 静态站 fallback Worker
scripts/                 构建和资源处理脚本
tests/                   自动检查
docs/                    实现、部署、后端配置、验收文档
```

## 常用命令

在项目根目录运行：

| 命令 | 作用 |
| --- | --- |
| `npm run dev` | 公开站开发服务器 |
| `npm run studio` | 本机 Studio 入口 |
| `npm run build:web` | EdgeOne 使用的前端构建，输出 `dist/client/` |
| `npm run test` | 全部不依赖构建产物的自动检查 |
| `npm run social:dev` | 互动 Worker 本地开发 |
| `npm run social:deploy` | 部署互动 Worker |
| `npm run social:migrate:remote` | 应用远程 D1 migration |

按修改范围选择专项测试，见[验收清单](docs/QA.md#自动检查)。可选 Sites 构建及产物检查见[部署说明](docs/DEPLOYMENT.md#可选-sites-打包)。
