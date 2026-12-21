# 项目结构与核心逻辑

> 这份文档只解释 HAKUNE 项目本身，不解释 React、Vite、Cloudflare 等通用用法。

本文维护内容模型、代码职责和交互实现。域名与构建见[部署](DEPLOYMENT.md)，Worker / Resend 配置见[互动后端配置](SOCIAL.md)，验证方法见[验收清单](QA.md)。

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
  └─ 网站名称、首页、About、页脚、favicon、分享信息、音效音量等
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

### `src/shared/` 与 `src/assets/`

公开站与 Studio 共用的布局规则集中在 [src/shared/layouts/](../src/shared/layouts/)，内容模型也从这里读取有效预设与布局 ID。

| 文件 | 负责内容 |
| --- | --- |
| `hero-cover-presets.js` | 首页封面预设和默认值 |
| `collection-entry-style.js` | 画集入口样式、诗句、排印坐标与叠层浮水印规则 |
| `exhibit-layout.js` | 章节类型与关联影像的布局选择 |
| `related-layouts.js` | 关联影像布局定义及有效 ID |

`src/shared/site-assets.js` 管理页面图标，默认图标位于 `src/assets/hakune-site-icon.png`。关于页与页脚使用的吉祥物图层位于 `src/assets/mascot/`。

### `src/App.jsx`

公开站最上层状态与页面编排，包括：

- 读取 `site.json`；
- 当前公开路由；
- 中文 / 日文；
- 明暗主题；
- 访客静音选择和音效生命周期；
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
| `modules/music/` | 音乐盒挂载、播放与后台切歌 |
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
#/music               音乐盒
#/collection/<id>     单个画集
```

这样静态站刷新时不依赖服务器理解每个 React 页面路径。

### 媒体构建与图片加载

| 职责 | 文件 |
| --- | --- |
| 生成多尺寸图片、音乐封面和邮件缩略图索引 | `scripts/public-assets.mjs` |
| 选择图片和封面尺寸、控制预加载 | `src/public/modules/shared/utils/media.js` |
| 验证构建产物和浏览器选图规则 | `tests/public-assets.test.mjs` |

生产构建通过 `import.meta.hakuneMedia` 注入图片索引。Studio 开发环境直接使用草稿 URL，构建不回写资料库。Vite 缓存按源文件内容、尺寸、质量与 sharp 版本区分。

正图按长边生成 960、1600 像素候选，使用实际宽度声明 srcset，跳过放大和未节省字节的版本。归档使用现有缩略图，灯箱和墨迹取样保留完整正图。

鼠标停留归档照片 300 毫秒后低优先级预取，按下时优先请求正图。灯箱等当前照片就绪再预取前后相邻作品。浏览器报告省流量或 3G 及以下时跳过推测性预取。

### 音乐盒

音乐盒曲目保存在 `content/site.json` 顶层 `musicTracks` 中，曲目合集保存在顶层 `musicCollections` 中（每首曲目通过可选 `collectionId` 关联到对应合集，合集支持可选 `subtitle` 与 `coverTrackId` 指定封面曲目）；Studio 上传的音频与内嵌专辑封面位于 `public/audio/`。导入时复用声音索引组件的浏览器端元数据读取，尝试提取标题、演奏者、时长和封面。

音乐盒空闲预热只取代码和模板，首次进入音乐路由时挂载播放器。列表与唱片标签分别优先使用 192、640 像素封面。正常网络下允许浏览器自动缓冲当前曲目，曲末 12 秒且已缓冲至末尾时请求下一首的元数据。单曲循环不预取下一首，省流量和慢速网络下当前曲目仅预载元数据。实际下载量由浏览器决定。

Studio 删除曲目遵循 draft 与显式保存流程。保存内容成功后，对照保存前后的曲目引用删除不再使用的 `public/audio/` 音频和封面文件；清理范围只包含先前已保存曲目引用的文件，不删除上传者的原始输入文件或其他未关联资源。

公开音乐盒由 `src/public/modules/music/MusicBoxPage.jsx` 挂载到站点应用中，沿用站点路由与明暗主题状态。播放器模板与运行逻辑继续保存在 `public/music-box.html` 和同目录组件模块中，样式限制在组件的 Shadow DOM 内，避免影响其他页面。合集与未归类单曲共用 Studio 编排的统一顺序，合集显示在首曲所在位置。点击合集行可在下方展开或收起曲目，多个合集可以同时展开。展开状态只影响目录显示，播放仍按全部曲目的总顺序连播。

播放器在各曲目间复用同一个音频元素。切歌和暂停由 `music-box-runtime.js` 同步控制，过期的 `play()` 回调不能再暂停当前曲目。后台切歌不等动画帧，`playback-start-guard.js` 在曲目开头检查实际播放时间。若当前播放位置已有足够数据，且时间在第一秒内连续两秒不动，原位暂停再播放一次。若仍卡住则显示暂停。缓冲和跳转期间不计时，正常播放满一秒、暂停、换曲或卸载后结束检查。

访客上次选择的曲目 ID 保存在浏览器 `localStorage`（`hakune-music-last-track-v2`），重新打开音乐盒时恢复唱片选择但不会自动播放；旧版按音频地址保存的记录仍可迁移读取。


### 样式

公开站样式按 [src/public/styles/index.css](../src/public/styles/index.css) 的导入顺序加载。墨迹显影由公开站和 Studio 预览共用，位于 `src/shared/styles/ink-bloom.css`，在公开站的音乐盒转场和纸幕样式之间加载。

`src/main.jsx` 在公开站样式入口之后加载 `src/public/styles/motion.css`。动画控制逻辑位于 `src/public/motion-controller.js`。

页头的标题、导航和 `.site-preference-controls` 共用 `.archive-nav` 的 `archive-chrome-in` 入场动画，起点为正上方。语言、主题、静音控件不再各自运行入场动画；响应式位置和减少动态效果规则仍由现有样式管理。

### 雨夜主题

WebGL 仅在玻璃分块和接缝处计算折射。水滴复用该位置的清晰夜景颜色，通过高光、边缘阴影和局部去雾呈现通透感。水滴网格每个槽位使用一个 RGBA32F 纹素，前三个通道保存位置和半径，第四个通道的整数部分记录拉伸量，小数部分记录一半的不透明度。

雨夜的窗外雨丝和玻璃水滴共用绘制时钟。按相邻绘制至少间隔 9.6 ms 筛选浏览器动画回调，稳定的 60 / 120 / 144 / 165 / 240 Hz 分别对应约 60 / 60 / 72 / 82.5 / 80 帧每秒。水滴按实际绘制间隔推进，单帧最多推进 50 ms，每个物理子步不超过 17 ms。雾气回凝每隔约 33 ms 或更久计算一次，擦拭和水滴轨迹随帧更新。隐藏页面或打开灯箱会暂停时钟，恢复时不追赶暂停期间的时间。

### 交互音效

音效是操作反馈，由 Web Audio 按交互触发，不在页面加载时自动播放，也不提供背景音乐。

| 播放类型 | 音量组 | 用途 / 来源 |
| --- | --- | --- |
| `select` | `click` | 短促点击声，由程序合成；主题、语言、章节导航和常规控件 |
| `open` | `shutter` | 主动打开照片；使用当前 MP3 快门素材 |
| `sweep` / `navigate` | `friction` | 程序合成擦划声；页面红线过渡及指定页内导航 |

主要职责：

- `src/public/interaction-audio.js`：音效合成、MP3 加载与解码、播放取消、分组增益和控件分类。
- `src/public/modules/shared/hooks/useInteractionSound.js`：公开站生命周期、访客静音持久化、点击/选择事件和过渡回调；Studio 内嵌预览不触发声音。
- `src/public/modules/shared/components/SoundSwitcher.jsx`：页头静音开关，灯箱不另设开关；存储键由 `src/shared/preferences.js` 定义为 `hakune-interaction-sound-v1`。与语言和主题一样使用 `localStorage`，切换时立即保存，关闭浏览器后重新访问同一网站时恢复上次选择。
- `src/shared/interaction-sound-settings.js`：公开站、Studio 和内容模型共用的三类音量标准化与增益换算。
- `src/public/audio/camera-shutter-v2.mp3`：唯一在用的快门素材，来自用户提供的 `DM_20261006113257_001_(1).mp3`，通过 Vite 导入打包；旧快门和翻页素材已移除。
- `src/public/styles/09-interaction-sound.css` 管理静音开关样式，页头统一入场动画位于 `02-archive-motion.css`。

`site.soundVolumes` 包含 `click`、`shutter`、`friction` 三个 0–1 数值。未配置时各组默认为 0.5；50% 对应原有音量，增益按 `值 × 2` 计算，100% 是基准的两倍。旧 `site.soundVolume` 按旧值除以 2 迁移到缺失的组，标准化后移除旧字段；保留的是内容兼容逻辑，控制器不再提供总音量 `setVolume()` API。当前实现未额外限制高音量峰值。

AudioContext 在首次有效交互后才建立。MP3 的成功结果和进行中的请求会复用；网络、HTTP 或解码失败不永久缓存，下一次主动打开照片可以重新尝试。失败或迟到的请求不会在原操作结束后补放声音。静音、关闭灯箱（含浏览器返回）、隐藏页面及卸载都会取消待播放或正在播放的音效。

点击当前已呈现页面的主导航保持静音。快门仅用于主动打开照片；灯箱内通过按钮、方向键或滑动切图保持静音，并取消待播放或正在播放的音效。关闭照片不播快门或擦划声。点击灯箱空白背景沿用关闭按钮的退出动画和音效取消逻辑；照片、文字、控件及评论面板不会触发背景关闭，拖动、滑动和双指缩放后的点击也不会误关闭。评论关闭按钮使用点击声，背景或 Escape 关闭保持静音。

---

## 4. `src/studio/`：本地编辑器

`src/Studio.jsx` 负责 Studio 总状态、选中项、预览、保存、撤销/重做等；具体区域统一拆在 `src/studio/modules/`。

主要模块：

| 位置 | 职责 |
| --- | --- |
| `modules/site/` | 网站基础设置、三类交互音效音量与试听 |
| `modules/photos/` | 照片资料库 |
| `modules/music/` | 曲目与合集管理、音频元数据读取 |
| `modules/collections/` | 画集设置 |
| `modules/chapters/` | 章节内容和关联影像布局 |
| `modules/covers/` | 封面预设 |
| `modules/social/` | 点赞评论后台入口 |
| `lib/media/` | EXIF、Canvas、图片转换、导入文件处理 |
| `api.js` | 调用 Vite 本地 `/__studio/*` API |
| `config.js` | Studio 视图、封面/章节布局预设等配置 |

Studio 样式入口为 [src/studio/styles/index.css](../src/studio/styles/index.css)，编辑器专用样式都放在同一目录。

左侧作品集树由 `modules/collections/components/CollectionTree.jsx` 渲染。拖动作品集封面或名称到另一作品集，或使用上移 / 下移按钮，直接调整 draft 中 `collections[]` 的顺序；当前选中的作品集与章节按 ID 保留。排序复用撤销 / 重做和显式保存流程，不自动保存。公开作品集入口和导航按保存后的数组顺序展示，草稿作品集仍按原有发布规则过滤。

章节的 `reverseDisplay` 设置仅在 `CollectionPage` 渲染该章时反转照片及关联组内照片的展示顺序，不修改 `works`、`photoGroups` 或派生的作品集照片顺序。Studio 的顺序列表保留原始编排；倒序显示设置支持撤销 / 重做与显式保存，其他页面继续使用原有排序逻辑。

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

网站设置中的 `modules/site/components/InteractionSoundSettings.jsx` 分别调节点击、快门和擦划音量，并复用公开站音频控制器提供显式试听。0% 时禁用对应试听按钮。音量修改进入 draft，支持撤销/重做；保存使用同一内容校验与原子写入流程，不自动保存。页面隐藏或组件卸载时停止试听。

### 照片导入流程

照片详情中的「替换照片」复用同一浏览器转换和上传流程。上传先生成独立的草稿资源路径，只修改原照片记录的 `src` / `thumbSrc` 和尺寸、比例、EXIF / GPS 等文件信息（新文件缺少的拍摄参数清空，日期缺失时使用文件修改日期）；照片 ID、公开编号、导入时间、文案、标签及封面 / 章节 / 关联组引用保留。替换进入草稿并支持撤销 / 重做，取消修改清理新资源。显式保存时将 Studio 图片与缩略图归入照片记录 ID 对应的文件名（如 `89.webp`），URL 附带内容哈希版本以避免旧图缓存；内容原子写入失败时恢复原图片，成功后清理草稿资源。保存响应返回最终内容，编辑器同步最终路径。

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

上传用的原图始终保留。显式保存成功、`content/site.json` 完成原子写入后，清理 `public/photos/studio/` 与 `public/photos/studio/thumbs/` 中不再被已保存照片资料库引用的网站生成 WebP 正图和缩略图，不保留无用上传。判断依据是照片记录的 `src` / `thumbSrc`，而不是是否放入公开画集；仍在资料库中的照片继续保留。清理逻辑集中在 `scripts/studio-assets.mjs`，保存时由 `vite.config.mjs` 调用。

---

## 5. 公开编号与内部 ID

这是项目里比较重要的约定：

- `photo.id` 是内部稳定 ID，也是图片文件名的一部分；
- 公开页面的 `01 / 02 / 03 ...` **不是** `photo.id`；
- 稳定公开编号保存在 `photo.publicNumber`；
- 当前可见已发布画集决定公开展示的照片范围，不重新生成已存储的编号数值；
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

配置步骤、邮件合并参数和缩略图地址见[邮件通知配置](SOCIAL.md#邮件通知配置)。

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
| 交互音效 / 快门素材 | `src/public/interaction-audio.js` + `src/public/audio/` |
| 访客静音 / 音效事件 | `src/public/modules/shared/hooks/useInteractionSound.js` |
| Studio 独立音量 / 试听 | `src/studio/modules/site/components/InteractionSoundSettings.jsx` |
| 图片占位 / 图片加载 | `src/public/modules/shared/components/DeferredImage.jsx` |
| 点赞评论前端 | `src/public/modules/social/` |
| Studio 照片导入 / EXIF | `src/studio/lib/media/` |
| Studio 内容保存 | `src/studio/api.js` + `vite.config.mjs` |
| 内容字段 / 校验 | `src/content-model.js` + `content/site.json` |
| API / D1 / 评论审核 | `social-worker/src/` |
| 邮件通知 | `social-worker/src/email/` |
| 公开站响应式样式 | `src/public/styles/04-mobile-layouts.css` |
| 灯箱 / 主题样式 | `src/public/styles/05-theme-lightbox.css` |

---

## 8. 不应混在一起的几套东西

- **公开照片编号** ≠ `photo.id`
- **内容数据** (`site.json`) ≠ **互动数据** (D1)
- **Studio** ≠ 公开管理后台
- 公开站样式在 `src/public/styles/`，Studio 样式在 `src/studio/styles/`，共用规则在 `src/shared/styles/`。
- **摄影站** (`www.hknterminal.top`) ≠ **索引站** (`nav.hknterminal.top`)

这些边界是后续维护时最值得保留的结构。
