# HAKUNE Photography 结构拆分记录

日期：2026-08-06

## 目标

本轮只调整代码组织结构，降低大文件维护成本。公开页面、Studio、灯箱、点赞评论、邮件通知、CSS 选择器、DOM 结构和动画参数均保持原逻辑。

## 公开站拆分

原 `src/App.jsx`：2711 行。

现 `src/App.jsx`：606 行，只保留顶层数据、路由状态和页面装配。其余移动到：

- `src/public/pages.jsx`：公开页面与作品展示组件。
- `src/public/Lightbox.jsx`：灯箱交互。
- `src/public/social-components.jsx`：点赞、评论与评论浮窗。
- `src/public/shared-components.jsx`：通用展示组件、图片加载、语言和主题切换。
- `src/public/photo-utils.js`：照片标题、日期、位置、描述等纯函数。
- `src/public/route-utils.js`：Hash 路由与滚动定位。
- `src/public/theme-utils.js`：主题变量与页面元信息。

## Studio 拆分

原 `src/Studio.jsx`：2147 行。

现 `src/Studio.jsx`：387 行，只保留编辑器主状态、保存历史、预览和顶层布局。其余移动到：

- `src/studio/panels/SitePanel.jsx`
- `src/studio/panels/CollectionPanel.jsx`
- `src/studio/panels/PhotosPanel.jsx`
- `src/studio/panels/ChapterPanel.jsx`
- `src/studio/ui.jsx`
- `src/studio/media.js`
- `src/studio/config.js`
- `src/studio/utils.js`
- `src/studio/LoadingScreen.jsx`

EXIF、Canvas 图片处理与数据格式化已与 React 主组件分离，后续可单独测试。

## CSS 拆分

`src/styles.css` 和 `src/studio.css` 现在只负责按顺序导入分段文件。

公开站 CSS：

- `src/styles/01-foundation.css`
- `src/styles/02-archive-motion.css`
- `src/styles/03-navigation-layouts.css`
- `src/styles/04-mobile-layouts.css`
- `src/styles/05-theme-lightbox.css`
- `src/styles/06-typography-alignment.css`
- `src/styles/07-cover-social.css`

Studio CSS：

- `src/studio-styles/01-foundation.css`
- `src/studio-styles/02-photo-library.css`
- `src/studio-styles/03-photo-metadata.css`
- `src/studio-styles/04-motion-related.css`
- `src/studio-styles/05-assets-theme.css`
- `src/studio-styles/06-cover-presets.css`
- `src/studio-styles/07-social-admin.css`

所有分段按原顺序拼接后，与上一版去重后的两个 CSS 文件逐字节一致，没有重排规则或修改声明。

## Social Worker 拆分

原 `social-worker/src/index.js`：892 行。

现入口约 336 行，只保留路由和点赞、评论、管理接口。新增：

- `social-worker/src/email/interaction-digest.js`：汇总邮件、队列和缩略图模板。
- `social-worker/src/lib/http.js`：响应、CORS、JSON 解析与 `HttpError`。
- `social-worker/src/lib/security.js`：访客身份、限流、Turnstile 和管理员鉴权。
- `social-worker/src/lib/text.js`：文本与布尔配置规范化。

未修改 D1 表结构，不需要运行新迁移。邮件默认网站地址和缩略图地址保持为带 `www` 的正式域名。

## 验证

- 内容模型测试：9/9。
- Sites Worker 测试：4/4。
- Social Worker 测试：8/8。
- 37 个 JavaScript/JSX 模块语法检查通过。
- 所有相对导入路径解析通过。
- CSS 分段括号检查通过。
- CSS 分段拼接结果与拆分前逐字节一致。
- 抽取的 App、Studio 和 Worker 函数体与拆分前一致；仅邮件默认域名继续使用 `https://www.hknterminal.top`。

## 构建说明

当前运行环境执行 `npm ci` 时，内部 npm 镜像缺少 `youch-core@0.3.3`，因此无法安装完整依赖并重新执行 Vite 构建。原有 `dist` 未修改，也没有把不完整的 `node_modules` 放入交付包。
