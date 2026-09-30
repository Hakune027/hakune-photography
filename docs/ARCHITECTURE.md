# 项目结构与核心逻辑

> 这份文档只解释 HAKUNE 项目本身，不解释 React、Vite、Cloudflare 等通用用法。

## 1. 总体结构

HAKUNE 不是传统“前端 + CMS 后台”结构，而是：

```text
公开站（只读 site.json）
        ▲
        │
content/site.json
        ▲
        │ 本机 HTTP 写入
Studio 编辑器
```

互动数据单独走后端：

```text
公开站 / Studio 互动管理
          │
          ▼
api.hknterminal.top
          │
          ▼
social-worker/src/index.js
          │
          ├── D1：点赞 / 评论 / 限流 / 邮件队列
          └── Cron：批量邮件 ──► Resend
```

因此项目内有两种数据：

1. **内容数据**：`content/site.json` + `public/photos/studio/`，随摄影站代码一起维护。
2. **互动数据**：Cloudflare D1，不存在于 `site.json`。

---

## 2. 根目录和重要文件

### `content/site.json`

整个摄影站的内容源，顶层结构为：

```text
schemaVersion
site
  └─ 网站名称、首页、About、页脚、favicon、分享信息等
theme
  └─ 纸色、文字色、强调色、环境动画参数等
photos[]
  └─ 图片地址、标题、描述、EXIF、GPS、日期等
collections[]
  └─ 画集、封面、章节、章节照片、布局等
```

照片记录常见字段包括：

- `id`
- `src` / `thumbSrc`
- `ja` / `zh` / `en`
- 多语言描述
- `capturedAt`
- `camera` / `focal` / `aperture` / `shutter` / `iso`
- `dimensions`
- `latitude` / `longitude`

### `src/content-model.js`

内容模型的公共规则层。负责：

- 内容标准化；
- 画集照片列表同步；
- 移除旧字段；
- 关联照片组合法化；
- 公开编号生成；
- 保存前完整性校验。

如果修改 `site.json` 的结构，优先检查这里以及对应 tests。

首页封面 preset 的有效 ID 集中在 `src/hero-cover-presets.js`；公开站、内容模型和 Studio 都复用这份规则，避免三处各自维护。

### `src/App.jsx`

公开站最上层状态与页面编排，包括：

- 读取 `site.json`；
- 当前公开路由；
- 中文 / 日文；
- 明暗主题；
- 页面切换；
- 灯箱状态；
- Studio 预览；
- 公开照片编号；
- 顶层导航和页脚行为。

不要把具体页面的大块 UI 重新塞回 `App.jsx`；页面实现已经拆到 `src/public/modules/`。

### `src/main.jsx`

应用入口。这里决定：

- 普通地址渲染公开站；
- `/studio` 在开发环境动态加载 Studio；
- 正式构建中访问 `/studio` 只显示“Studio 只在本机开放”；
- 初始语言和主题；
- 移动端稳定 viewport 参数。

### `vite.config.mjs`

除了 Vite 配置，还包含 **Studio 的本地写入 API**：

```text
GET  /__studio/content   读取 content/site.json
PUT  /__studio/content   校验并原子写入 site.json
POST /__studio/upload    写入正图与缩略图
```

这几个接口会检查请求是否来自本机回环地址，因此它们不是公开 CMS API。

---

## 3. `src/public/`：公开站

### 页面模块

| 目录 | 职责 |
| --- | --- |
| `modules/home/` | 首页 Hero、近期作品、首页 About |
| `modules/collections/` | 画集入口页 |
| `modules/collection/` | 单个画集、章节、作品卡、关联影像布局 |
| `modules/archive/` | 全部照片 / Archive |
| `modules/about/` | 关于页、邮箱复制、索引站入口 |
| `modules/lightbox/` | 全屏灯箱、缩放、图片信息、GPS 外链 |
| `modules/navigation/` | Archive / 页面导航相关组件 |
| `modules/social/` | 点赞、评论、Turnstile 及相关 hooks/services |
| `modules/shared/` | 多页面共用的图片、切换器、环境装饰等 |

近期作品的宽图独占行、普通照片重新配对与两列比例计算集中在 `modules/home/utils/recent-layout.js`，组件只负责渲染。

### 路由

公开站使用 hash 路由，核心规则在 `src/public/route-utils.js`：

```text
#/                    首页
#/collections         画集入口
#/archive             全部照片
#/about               关于
#/collection/<id>     单个画集
```

这样静态站刷新时不依赖服务器理解每个 React 页面路径。

### 样式

`src/styles.css` 是公开站样式入口，实际规则拆在 `src/styles/`：

```text
01-foundation.css
02-archive-motion.css
03-navigation-layouts.css
04-mobile-layouts.css
05-theme-lightbox.css
06-typography-alignment.css
07-cover-social.css
08-photo-exhibition.css
```

动画公共逻辑还涉及：

- `src/motion-controller.js`
- `src/motion.css`

---

## 4. `src/studio/`：本地编辑器

`src/Studio.jsx` 负责 Studio 总状态、选中项、预览、保存、撤销/重做等；具体区域统一拆在 `src/studio/modules/`。旧的 `src/studio/panels/` 兼容转发层已经移除。

主要模块：

| 位置 | 职责 |
| --- | --- |
| `modules/site/` | 网站基础设置 |
| `modules/photos/` | 照片资料库 |
| `modules/collections/` | 画集设置 |
| `modules/chapters/` | 章节内容和关联影像布局 |
| `modules/covers/` | 封面预设 |
| `modules/social/` | 点赞评论后台入口 |
| `lib/media/` | EXIF、Canvas、图片转换、导入文件处理 |
| `api.js` | 调用 Vite 本地 `/__studio/*` API |
| `config.js` | Studio 视图、封面/章节布局预设等配置 |

Studio 样式入口为 `src/studio.css`，拆分文件位于 `src/studio-styles/`。

### 保存流程

```text
Studio draft
   │
   ▼
saveStudioContent()
   │
   ▼
PUT /__studio/content
   │
   ▼
validateContentModel()
   │
   ▼
临时文件写入
   │
   ▼
原子 rename → content/site.json
```

### 照片导入流程

```text
原始图片
   │
   ├── EXIF 读取
   │     ├─ 拍摄时间
   │     ├─ 相机 / 焦段 / 光圈 / 快门 / ISO
   │     └─ GPS
   │
   ├── 浏览器 Canvas 处理
   │     ├─ 展示 WebP
   │     └─ 缩略 WebP
   │
   ▼
POST /__studio/upload
   │
   ├─ public/photos/studio/<id>.webp
   └─ public/photos/studio/thumbs/<id>.webp
```

删除照片记录并保存后，会清理 `public/photos/studio/` 与 `public/photos/studio/thumbs/` 中不再被 `site.json` 引用的 Studio WebP；电脑上的原始照片不会删除。清理逻辑集中在 `scripts/studio-assets.mjs`。

---

## 5. 公开编号与内部 ID

这是项目里比较重要的约定：

- `photo.id` 是内部稳定 ID，也是图片文件名的一部分；
- 公开页面的 `01 / 02 / 03 ...` **不是** `photo.id`；
- 稳定公开编号保存在 `photo.publicNumber`；
- `createPublicPhotoNumberMap()` 读取这些稳定编号生成页面映射；
- 删除照片后其他照片编号不会整体前移，新照片会优先补当前最低空号。

因此不要为了调整公开编号去改照片 ID。

---

## 6. 点赞 / 评论后端

入口：`social-worker/src/index.js`

主要接口：

```text
GET    /health
GET    /photos/<id>/social
POST   /photos/<id>/like
DELETE /photos/<id>/like
GET    /photos/<id>/comments
POST   /photos/<id>/comments
DELETE /photos/<id>/comments/<comment-id>
GET    /admin/stats
GET    /admin/comments
PATCH  /admin/comments/<comment-id>
DELETE /admin/comments/<comment-id>
```

Worker 使用 D1 保存：

- 点赞；
- 评论及状态；
- 匿名访客哈希；
- 限流信息；
- 待发送邮件事件。

数据库结构变化通过 `social-worker/migrations/` 管理。

### 邮件通知

`social-worker/src/email/interaction-digest.js` 负责：

1. 点赞 / 评论发生后把通知事件写入 D1；
2. Worker Cron 周期性调用 `scheduled()`；
3. 合并一定时间窗口内的互动；
4. 通过 Resend 发送汇总邮件；
5. 使用幂等键避免同一批次重复发送。

专项配置见根目录 `EMAIL_NOTIFY_SETUP.md`。

---

## 7. 修改功能时从哪里找

| 要修改的内容 | 首先查看 |
| --- | --- |
| 首页 | `src/public/modules/home/` |
| 画集入口 | `src/public/modules/collections/` |
| 单个画集 / 章节布局 | `src/public/modules/collection/` |
| 全部照片 | `src/public/modules/archive/` |
| About | `src/public/modules/about/` |
| 灯箱 / GPS | `src/public/modules/lightbox/` |
| 图片占位 / 图片加载 | `src/public/modules/shared/components/DeferredImage.jsx` |
| 点赞评论前端 | `src/public/modules/social/` |
| Studio 照片导入 / EXIF | `src/studio/lib/media/` |
| Studio 内容保存 | `src/studio/api.js` + `vite.config.mjs` |
| 内容字段 / 校验 | `src/content-model.js` + `content/site.json` |
| API / D1 / 评论审核 | `social-worker/src/` |
| 邮件通知 | `social-worker/src/email/` |
| 公开站响应式样式 | `src/styles/04-mobile-layouts.css` |
| 灯箱 / 主题样式 | `src/styles/05-theme-lightbox.css` |

---

## 8. 不应混在一起的几套东西

- **公开照片编号** ≠ `photo.id`
- **内容数据** (`site.json`) ≠ **互动数据** (D1)
- **Studio** ≠ 公开管理后台
- **公开站 CSS** (`src/styles/`) ≠ **Studio CSS** (`src/studio-styles/`)
- **摄影站** (`www.hknterminal.top`) ≠ **索引站** (`nav.hknterminal.top`)

这些边界是后续维护时最值得保留的结构。
