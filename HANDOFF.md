# Hakune Photography 项目交接

更新日期：2026-08-03

## 项目组成

这是一个本地维护、静态发布的个人摄影档案项目。

- 公开摄影网站：React + Vite
- 本地编辑器：`/studio`
- 内容数据：`content/site.json`
- 新导入展示图：`public/photos/studio/`
- 新导入缩略图：`public/photos/studio/thumbs/`

公开页面使用 Hash 路由：

```text
#/collections
#/archive
#/about
#/collection/<collection-id>
```

## 当前视觉与交互

- 暖白纸张、石墨文字与线条、克制朱红强调色。
- 保留现有封面角标、边缘几何线、章节索引、路由过渡、图片显影、悬浮和灯箱缩放。
- 不改变现有页面密度、间距、字体和动效，除非用户明确要求。
- 默认界面语言为简体中文，可切换日语；英文作为辅助信息。

## 内容模型

```text
分类
└─ 章节 / 展示区块
   └─ 照片
```

核心规则：

- 公开编号根据已发布分类中的照片顺序实时计算。
- 公开编号与照片内部 ID 完全分开。
- `collection.photoIds` 由封面和章节照片自动同步。
- 已删除的 `slug` 与 `groupBy` 不再使用。
- 所有引用必须指向存在的照片。

共享内容逻辑位于：

```text
src/content-model.js
```

Studio 保存接口和测试使用同一套校验规则，避免两边标准不一致。

## Studio 保存流程

1. 打开 Studio 时，通过 `GET /__studio/content` 读取 `content/site.json`。
2. 编辑操作先进入浏览器内存中的草稿。
3. 点击保存或按 `Ctrl + S` 后，通过 `PUT /__studio/content` 写回文件。
4. 写入前会校验 ID、默认分类、封面和章节引用。
5. 配置文件先写入临时文件，再原子替换 `content/site.json`。
6. 保存过程中继续编辑时，新修改不会被旧保存快照覆盖；保存完成后仍显示“尚未保存”。

图片文件与配置记录分开保存。图片上传成功后即写入磁盘；批量导入中个别照片失败时，已经成功的照片仍会加入草稿，避免产生无记录的孤儿图片。

## 当前不包含的功能

项目不包含任何 AI 或自动翻译功能：

- 无 Gemini 接口
- 无 Translator 接口
- 无 API Key 设置
- 无单张或批量 AI 命名

不要在未明确要求时恢复这些功能。

## 关键文件

| 文件 | 用途 |
|---|---|
| `content/site.json` | 网站内容与配置 |
| `src/App.jsx` | 公开页面与路由 |
| `src/styles.css` | 公开页面样式与动效 |
| `src/Studio.jsx` | 本地编辑器 |
| `src/studio.css` | 编辑器样式 |
| `src/content-model.js` | 内容同步、公开编号和校验 |
| `src/exhibit-layout.js` | 章节布局解析 |
| `vite.config.mjs` | Vite 与本地 Studio 接口 |
| `tests/content-model.test.mjs` | 内容模型测试 |
| `tests/sites-worker.test.mjs` | 发布 Worker 测试 |

## 本地命令

```bash
npm run dev
npm run studio
npm run test:content
npm run build
npm run test:sites
```

修改 `vite.config.mjs` 后必须重启 Vite。

## 发布文件

构建完成后应存在：

```text
dist/client/index.html
dist/server/index.js
dist/.openai/hosting.json
```
