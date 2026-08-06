import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowClockwise,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowsIn,
  ArrowsOut,
  CaretDown,
  Check,
  ChatCenteredDots,
  Desktop,
  DeviceMobile,
  Eye,
  FloppyDisk,
  FolderOpen,
  ImageSquare,
  Layout,
  MagnifyingGlass,
  Plus,
  SlidersHorizontal,
  Trash,
  UploadSimple,
  X,
  Moon,
  SunDim,
} from "@phosphor-icons/react";
import "./studio.css";
import { chapterPhotoIds, createPublicPhotoNumberMap, normalizeContent } from "./content-model";
import { getStudioExhibitType } from "./exhibit-layout";
import { defaultSiteIcon, setDocumentFavicon } from "./site-assets";
import { SocialAdminPanel } from "./SocialAdminPanel";

const primaryViews = [
  { id: "site", labelZh: "网站设置", labelJa: "サイト設定", icon: SlidersHorizontal },
  { id: "photos", labelZh: "照片资料库", labelJa: "写真ライブラリ", icon: ImageSquare },
  { id: "social", labelZh: "互动管理", labelJa: "リアクション管理", icon: ChatCenteredDots },
];

const languageLabels = {
  zh: { name: "简体中文", nameJa: "簡体中国語", hint: "默认语言", hintJa: "既定言語" },
  ja: { name: "日本語", nameJa: "日本語", hint: "访客可切换", hintJa: "訪問者が切替可能" },
  en: { name: "ENGLISH", nameJa: "ENGLISH", hint: "辅助信息", hintJa: "補助情報" },
};

const exhibitTypes = {
  zh: [
    ["auto", "自动编排 · 推荐"],
    ["editorial", "画册流 · 错落留白"],
    ["grid", "规整网格 · 适合多图"],
    ["sequence", "纵向叙事 · 大图交替"],
  ],
  ja: [
    ["auto", "自動レイアウト · 推奨"],
    ["editorial", "写真集フロー · 余白を活かす"],
    ["grid", "整列グリッド · 多数の写真向け"],
    ["sequence", "縦方向の物語 · 大判交互"],
  ],
};

const exhibitTypeDescriptions = {
  zh: {
    auto: "按照片数量自动切换单幅、双幅、三幅或多图画册流。",
    editorial: "用大小与位置变化制造画册节奏，照片再多也会继续排版。",
    grid: "统一列宽、连续向下扩展，适合照片较多且需要清楚浏览的区块。",
    sequence: "每张照片保持较大尺寸并左右交替，适合强调观看顺序。",
  },
  ja: {
    auto: "写真数に応じて単写真・2枚・3枚・複数写真の流れを自動で切り替えます。",
    editorial: "大きさと位置の変化で写真集らしいリズムを作り、写真が増えても継続して配置します。",
    grid: "列幅を揃えて下方向へ連続配置します。写真が多く、明快に閲覧させたい章に向きます。",
    sequence: "各写真を大きく保ちながら左右交互に配置し、見る順序を強調します。",
  },
};

const heroCoverPresets = {
  zh: [
    { id: "editorial", label: "编辑分栏", hint: "保留当前构图，标题在左、主图在右。" },
    { id: "reverse", label: "反向分栏", hint: "主图移到左侧，文字与信息位于右侧。" },
    { id: "centered", label: "居中画册", hint: "标题居中置顶，主图在下方完整展开。" },
    { id: "immersive", label: "全幅影像", hint: "以大幅照片为主，文字叠放在半透明纸面上。" },
    { id: "poster", label: "纵向海报", hint: "主图居中，标题与档案信息分列两侧。" },
  ],
  ja: [
    { id: "editorial", label: "編集分割", hint: "現在の構成を保ち、文字を左、写真を右に置きます。" },
    { id: "reverse", label: "反転分割", hint: "写真を左、文字と情報を右に配置します。" },
    { id: "centered", label: "中央写真集", hint: "見出しを中央上部に置き、写真を下に広く見せます。" },
    { id: "immersive", label: "全幅写真", hint: "大きな写真を主役にし、半透明の紙面へ文字を重ねます。" },
    { id: "poster", label: "縦型ポスター", hint: "写真を中央に置き、見出しと情報を左右に分けます。" },
  ],
};

const heroCoverPresetIds = new Set(heroCoverPresets.zh.map((preset) => preset.id));

function normalizeHeroCoverPreset(value) {
  return heroCoverPresetIds.has(value) ? value : "editorial";
}

function HeroCoverPresetPreview({ preset, src }) {
  return (
    <span className={`studio-hero-preset-preview studio-hero-preset-preview--${preset}`} aria-hidden="true">
      <i className="studio-hero-preset-preview__copy"><b /><b /><em /></i>
      <i className="studio-hero-preset-preview__image">{src && <img src={src} alt="" />}</i>
      <i className="studio-hero-preset-preview__meta"><b /><b /><b /></i>
    </span>
  );
}

const relatedLayoutPresets = {
  zh: [
    { id: "auto", label: "自动", hint: "按照片数量自动选择双联、三联或小网格。" },
    { id: "pair", label: "双联对页", hint: "两列并置，适合成对呼应的照片。" },
    { id: "trio", label: "三联画", hint: "三张等宽连续展开，节奏简洁。" },
    { id: "grid", label: "规整网格", hint: "统一尺寸的多图矩阵，浏览效率最高。" },
    { id: "stack", label: "错落堆叠", hint: "照片轻微旋转并重叠，形成实体印样感。" },
    { id: "polaroid", label: "拍立得卡片", hint: "白边相纸、轻微倾斜和克制阴影。" },
    { id: "filmstrip", label: "胶片条", hint: "浅色胶片框与齿孔节奏，保留连续观看感。" },
    { id: "contact", label: "联系印样", hint: "暖白工作台式网格，紧凑但不脱离页面气质。" },
    { id: "editorial", label: "杂志拼贴", hint: "大小错落与留白并置，强调画册编辑感。" },
    { id: "hero", label: "主图焦点", hint: "首张作为主视觉，其余照片形成辅助序列。" },
    { id: "stagger", label: "阶梯错位", hint: "照片上下错位排列，保持秩序同时增加流动感。" },
  ],
  ja: [
    { id: "auto", label: "自動", hint: "枚数に応じて2枚組・3枚組・小グリッドを選びます。" },
    { id: "pair", label: "見開き2枚", hint: "2列で並べ、対になる写真を見せます。" },
    { id: "trio", label: "3連作", hint: "3枚を同じ幅で連続させる簡潔な構成です。" },
    { id: "grid", label: "整列グリッド", hint: "均一なサイズの多写真マトリクスです。" },
    { id: "stack", label: "重ね置き", hint: "写真を少し回転・重ねてプリントの質感を作ります。" },
    { id: "polaroid", label: "ポラロイド", hint: "白い余白、控えめな傾きと影を使います。" },
    { id: "filmstrip", label: "フィルムストリップ", hint: "明るいフィルム枠とパーフォレーションで連続感を残します。" },
    { id: "contact", label: "コンタクトシート", hint: "温かい白の作業台に、写真と番号を整然と並べます。" },
    { id: "editorial", label: "エディトリアル", hint: "大小と余白を組み合わせ、写真集らしく編集します。" },
    { id: "hero", label: "メイン写真", hint: "1枚目を主役にし、残りを補助写真として配置します。" },
    { id: "stagger", label: "段違い", hint: "上下にずらし、秩序を保ちながら流れを作ります。" },
  ],
};

function RelatedLayoutPreview({ layout }) {
  return (
    <span className={`studio-related-layout-preview studio-related-layout-preview--${layout}`} aria-hidden="true">
      {Array.from({ length: 6 }, (_, index) => <i key={index} />)}
    </span>
  );
}

const previewDevices = {
  desktop: { width: 1440, height: 1024, labelZh: "桌面", labelJa: "デスクトップ" },
  mobile: { width: 390, height: 844, labelZh: "手机", labelJa: "モバイル" },
};

const StudioUiContext = createContext({
  language: "zh",
  ui: (zh) => zh,
});

function normalizeThemeMode(value, fallback = "light") {
  return value === "dark" || value === "light" ? value : fallback;
}

function useStudioUi() {
  return useContext(StudioUiContext);
}

const inputDate = (timestamp) => {
  const value = new Date(timestamp);
  return [value.getDate(), value.getMonth() + 1, value.getFullYear()].map((item, index) => index < 2 ? String(item).padStart(2, "0") : item).join(".");
};

const clone = (value) => structuredClone(value);

function studioPublicNumberMap(content) {
  const publishedCollections = (content.collections || [])
    .filter((collection) => collection.status !== "draft" && (collection.exhibits || []).length > 0);
  return createPublicPhotoNumberMap(content, publishedCollections);
}

function studioPublicNumberLabel(publicNumber) {
  return publicNumber || "—";
}

function ReadOnlyMetadataItem({ label, value, wide = false }) {
  const { ui } = useStudioUi();
  const isMissing = !String(value || "").trim();
  return (
    <div className={`asset-metadata-item${wide ? " is-wide" : ""}${isMissing ? " is-missing" : ""}`}>
      <span>{label}</span>
      <strong>{String(value || "").trim() || ui("未读取", "未取得")}</strong>
    </div>
  );
}

function chapterKey(collectionId, exhibitId) {
  return `${collectionId}::${exhibitId}`;
}

function parseChapterKey(value) {
  const separator = value.indexOf("::");
  if (separator < 0) return { collectionId: "", exhibitId: "" };
  return { collectionId: value.slice(0, separator), exhibitId: value.slice(separator + 2) };
}

function Field({ label, value = "", onChange, multiline = false, type = "text", hint }) {
  const Input = multiline ? "textarea" : "input";
  return (
    <label className={`studio-field${multiline ? " is-multiline" : ""}`}>
      <span>{label}</span>
      <Input
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        rows={multiline ? 4 : undefined}
        step={type === "number" ? "any" : undefined}
        inputMode={type === "number" ? "decimal" : undefined}
      />
      {hint && <small>{hint}</small>}
    </label>
  );
}

function SelectField({ label, value, onChange, children }) {
  return (
    <label className="studio-field">
      <span>{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)}>{children}</select>
    </label>
  );
}

function LocalImageAssetField({
  value = "",
  onChange,
  fallbackSrc = "",
  previewShape = "portrait",
  maxSide = 1200,
  outputType = "image/webp",
  quality = 0.9,
  square = false,
  uploadLabelZh = "从本地上传",
  uploadLabelJa = "ローカルから選択",
  replaceLabelZh = "更换图片",
  replaceLabelJa = "画像を変更",
  removeLabelZh = "移除图片",
  removeLabelJa = "画像を削除",
  hintZh = "图片会压缩后保存在站点内容中。",
  hintJa = "画像は圧縮され、サイト内容に保存されます。",
}) {
  const { ui } = useStudioUi();
  const inputRef = useRef(null);
  const [processing, setProcessing] = useState(false);
  const previewSrc = value || fallbackSrc;

  const handleFile = async (file) => {
    if (!file || !file.type.startsWith("image/")) return;
    setProcessing(true);
    try {
      const dataUrl = await imageAssetDataUrl(file, { maxSide, outputType, quality, square });
      onChange(dataUrl);
    } catch (error) {
      window.alert(ui(`图片处理失败：${error.message}`, `画像の処理に失敗しました：${error.message}`));
    } finally {
      setProcessing(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  return (
    <div className={`studio-image-asset-editor is-${previewShape}`}>
      <div className={`studio-image-asset-editor__preview${previewSrc ? " has-image" : ""}`}>
        {previewSrc
          ? <img src={previewSrc} alt="" />
          : <ImageSquare size={28} weight="thin" aria-hidden="true" />}
      </div>
      <div className="studio-image-asset-editor__controls">
        <div className="studio-image-asset-editor__actions">
          <label className={`studio-button studio-button--ghost${processing ? " is-disabled" : ""}`}>
            <UploadSimple size={15} />
            {processing ? ui("处理中…", "処理中…") : value ? ui(replaceLabelZh, replaceLabelJa) : ui(uploadLabelZh, uploadLabelJa)}
            <input
              ref={inputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={processing}
              onChange={(event) => handleFile(event.target.files?.[0])}
            />
          </label>
          {value && (
            <button className="studio-button studio-button--ghost" type="button" onClick={() => onChange("")} disabled={processing}>
              <Trash size={15} /> {ui(removeLabelZh, removeLabelJa)}
            </button>
          )}
        </div>
        <small>{ui(hintZh, hintJa)}</small>
      </div>
    </div>
  );
}

function AboutAvatarField({ value = "", alt = "", onChange, onAltChange }) {
  const { ui } = useStudioUi();
  return (
    <div className="studio-avatar-editor">
      <LocalImageAssetField
        value={value}
        onChange={onChange}
        previewShape="portrait"
        maxSide={1200}
        outputType="image/webp"
        quality={0.9}
        hintZh="从电脑选择头像；上传后会压缩并随网站内容保存，不会加入照片资料库。"
        hintJa="パソコンからポートレートを選択します。圧縮後にサイト内容へ保存され、写真ライブラリには追加されません。"
      />
      <Field
        label={ui("头像替代文字", "ポートレートの代替テキスト")}
        value={alt}
        onChange={onAltChange}
        hint={ui("留空时自动使用作者名称。", "空欄の場合は作者名を使用します。")}
      />
    </div>
  );
}

function PanelHeading({ eyebrow, title, description, action }) {
  return (
    <header className="studio-panel-heading">
      <div><span>{eyebrow}</span><h1>{title}</h1><p>{description}</p></div>
      {action}
    </header>
  );
}

function StudioCard({ eyebrow, title, description, action, children, className = "" }) {
  return (
    <section className={`studio-card ${className}`}>
      <header className="studio-card__header">
        <div><span>{eyebrow}</span><h2>{title}</h2>{description && <p>{description}</p>}</div>
        {action}
      </header>
      <div className="studio-card__body">{children}</div>
    </section>
  );
}

function LanguageTabs({ value, onChange, languages = ["zh", "ja", "en"] }) {
  const { language: uiLanguage, ui } = useStudioUi();
  return (
    <div className="studio-language-tabs" role="tablist" aria-label={ui("编辑语言", "編集する言語")}>
      {languages.map((language) => (
        <button type="button" role="tab" aria-selected={value === language} onClick={() => onChange(language)} key={language}>
          <b>{uiLanguage === "ja" ? languageLabels[language].nameJa : languageLabels[language].name}</b>
          <small>{uiLanguage === "ja" ? languageLabels[language].hintJa : languageLabels[language].hint}</small>
        </button>
      ))}
    </div>
  );
}

function StatusPill({ status }) {
  const { ui } = useStudioUi();
  return <span className={`studio-status-pill is-${status}`}>{status === "published" ? ui("公开", "公開") : ui("草稿", "下書き")}</span>;
}

function parsePhotoDate(value = "") {
  const [day, month, year] = String(value).split(".").map(Number);
  return year && month && day ? new Date(year, month - 1, day).getTime() : 0;
}

function SitePanel({ draft, mutate }) {
  const { language: uiLanguage, ui } = useStudioUi();
  const [language, setLanguage] = useState("zh");
  const [coverPickerOpen, setCoverPickerOpen] = useState(false);
  const updateSite = (key, value) => mutate((next) => { next.site[key] = value; });
  const updateTheme = (key, value) => mutate((next) => { next.theme[key] = value; });
  const publicNumberMap = useMemo(() => studioPublicNumberMap(draft), [draft.collections, draft.photos]);
  const defaultCollection = draft.collections.find((item) => item.id === draft.site.defaultCollectionId) || draft.collections[0];
  const fallbackHeroPhoto = draft.photos.find((photo) => photo.id === defaultCollection?.coverPhotoId) || draft.photos[0];
  const heroPhoto = draft.photos.find((photo) => photo.id === draft.site.heroPhotoId) || fallbackHeroPhoto;
  const heroPreset = normalizeHeroCoverPreset(draft.site.heroCoverPreset);
  const presetOptions = heroCoverPresets[uiLanguage] || heroCoverPresets.zh;

  const heroFields = {
    ja: { eyebrow: "heroEyebrow", title: "heroTitleJa", action: "heroAction" },
    zh: { eyebrow: "heroEyebrowZh", title: "heroTitleZh", action: "heroActionZh" },
    en: { title: "heroTitleEn", action: "heroActionEn" },
  }[language];

  const aboutFields = {
    ja: { label: "aboutLabel", lead: "aboutLead", body: "aboutJa", footer: "footerText" },
    zh: { label: "aboutLabelZh", lead: "aboutLeadZh", body: "aboutZh", footer: "footerTextZh" },
    en: { body: "aboutEn" },
  }[language];

  return (
    <div className="studio-panel-content">
      <PanelHeading eyebrow="SITE" title={ui("网站设置", "サイト設定")} description={ui("只处理全站身份、首页文案、作者信息和主题。分类与章节从左侧内容树进入。", "サイト全体の名称、ホーム文言、作者情報、テーマを設定します。作品集と章は左側のコンテンツツリーから編集します。")} />

      <div className="studio-page-grid studio-page-grid--site">
        <div className="studio-site-sidebar">
          <StudioCard eyebrow="IDENTITY" title={ui("站点身份", "サイト情報")} description={ui("控制页面左上角名称、浏览器标签名称和首页主分类。", "左上の名称、ブラウザータブ名、ホームの主作品集を設定します。")}>
            <div className="studio-form-grid studio-form-grid--single">
              <Field label={ui("档案名称", "アーカイブ名")} value={draft.site.archiveName} onChange={(value) => updateSite("archiveName", value)} />
              <Field
                label={ui("网页名称（浏览器标签）", "ページ名（ブラウザータブ）")}
                value={draft.site.browserTitle || ""}
                onChange={(value) => updateSite("browserTitle", value)}
                hint={ui("留空时使用“档案名称 — 写真作品集”；Studio 标签会自动追加“— 编辑器”。", "空欄の場合は「アーカイブ名 — 写真作品集」を使用し、Studio のタブには「— 编辑器」が自動で追加されます。")}
              />
              <Field
                label={ui("外部分享简介", "外部共有の説明")}
                value={draft.site.shareDescription || ""}
                onChange={(value) => updateSite("shareDescription", value)}
                hint={ui("用于 QQ、微信、搜索结果等链接卡片。修改后需要重新构建并部署；留空时自动生成通用简介。", "QQ・WeChat・検索結果などのリンクカードに使用します。変更後は再ビルドと再デプロイが必要です。空欄の場合は共通説明を自動生成します。")}
                multiline
              />
              <Field label={ui("联系邮箱", "連絡先メール")} value={draft.site.contactEmail || "2228055359@qq.com"} onChange={(value) => updateSite("contactEmail", value)} />
              <SelectField label={ui("首页主分类", "ホームの主作品集")} value={draft.site.defaultCollectionId} onChange={(value) => updateSite("defaultCollectionId", value)}>
                {draft.collections.map((item) => <option value={item.id} key={item.id}>{item.titleZh?.replace(/\n/g, " ") || item.titleJa.replace(/\n/g, " ")}</option>)}
              </SelectField>
            </div>
          </StudioCard>

          <StudioCard eyebrow="SITE ICON" title={ui("网页图标", "サイトアイコン")} description={ui("控制浏览器标签页与设备收藏时显示的图标。", "ブラウザータブや端末のお気に入りに表示するアイコンを設定します。")}>
            <LocalImageAssetField
              value={draft.site.faviconSrc || ""}
              fallbackSrc={defaultSiteIcon}
              onChange={(value) => updateSite("faviconSrc", value)}
              previewShape="square"
              maxSide={256}
              outputType="image/png"
              quality={1}
              square
              uploadLabelZh="从本地上传图标"
              uploadLabelJa="ローカルからアイコンを選択"
              replaceLabelZh="更换图标"
              replaceLabelJa="アイコンを変更"
              removeLabelZh="恢复默认图标"
              removeLabelJa="既定アイコンに戻す"
              hintZh="默认使用照片夹图标；上传图片会自动缩放为透明方形图标。"
              hintJa="既定では写真クリップのアイコンを使用します。画像は透明な正方形アイコンへ自動調整されます。"
            />
          </StudioCard>

          <StudioCard eyebrow="PORTRAIT" title={ui("关于页头像", "紹介ページのポートレート")} description={ui("从电脑上传作者头像，可随时更换或隐藏。", "パソコンから作者ポートレートをアップロードし、いつでも変更・非表示にできます。")}>
            <AboutAvatarField
              value={draft.site.aboutAvatarSrc || ""}
              alt={draft.site.aboutAvatarAlt || ""}
              onChange={(value) => updateSite("aboutAvatarSrc", value)}
              onAltChange={(value) => updateSite("aboutAvatarAlt", value)}
            />
          </StudioCard>

          <StudioCard eyebrow="APPEARANCE" title={ui("视觉参数", "表示設定")} description={ui("低频设置集中在这里。", "変更頻度の低い表示設定をまとめています。")}>
            <div className="studio-color-grid">
              {[["paper", ui("纸张", "背景")], ["ink", ui("文字", "文字")], ["muted", ui("辅助文字", "補助文字")], ["accent", ui("强调色", "アクセント")]].map(([key, label]) => (
                <label className="studio-color" key={key}><input type="color" value={draft.theme[key]} onChange={(event) => updateTheme(key, event.target.value)} /><span>{label}</span><code>{draft.theme[key]}</code></label>
              ))}
            </div>
            <div className="studio-range-grid studio-range-grid--stacked">
              <label className="studio-range"><span>{ui("背景线条透明度", "背景線の不透明度")} <b>{draft.theme.ambientOpacity}</b></span><input type="range" min="0" max="0.8" step="0.05" value={draft.theme.ambientOpacity} onChange={(event) => updateTheme("ambientOpacity", Number(event.target.value))} /></label>
              <label className="studio-range"><span>{ui("漂浮周期", "浮遊周期")} <b>{draft.theme.motionSeconds} {ui("秒", "秒")}</b></span><input type="range" min="30" max="140" step="2" value={draft.theme.motionSeconds} onChange={(event) => updateTheme("motionSeconds", Number(event.target.value))} /></label>
            </div>
          </StudioCard>
        </div>

        <StudioCard eyebrow="HOME COVER" title={ui("首页主封面", "ホームのメインカバー")} description={ui("主封面照片可独立于首页主分类，并可从五种版式中切换。", "ホームの主写真を作品集カバーとは別に選び、5種類のレイアウトを切り替えられます。")} className="studio-home-cover-card">
          <div className="studio-home-cover-settings">
            <div className="studio-home-cover-photo">
              <button type="button" className="studio-home-cover-photo__button" onClick={() => setCoverPickerOpen(true)}>
                <span className="studio-home-cover-photo__image">
                  {heroPhoto && <img src={heroPhoto.thumbSrc || heroPhoto.src} alt="" />}
                  <i>{draft.site.heroPhotoId ? ui("独立封面", "個別カバー") : ui("跟随主分类", "主作品集に連動")}</i>
                </span>
                <span className="studio-home-cover-photo__copy">
                  <small>{ui("主封面照片", "メインカバー写真")}</small>
                  <b>{heroPhoto?.zh || heroPhoto?.ja || heroPhoto?.en || ui("未命名", "名称未設定")}</b>
                  <em>{ui("公开", "公開")} {studioPublicNumberLabel(publicNumberMap.get(heroPhoto?.id))} · {ui("索引", "索引")} {heroPhoto?.id || "—"}</em>
                </span>
                <CaretDown size={15} />
              </button>
              {draft.site.heroPhotoId && (
                <button className="studio-home-cover-photo__reset" type="button" onClick={() => updateSite("heroPhotoId", "")}>
                  {ui("恢复跟随首页主分类封面", "主作品集カバーとの連動に戻す")}
                </button>
              )}
            </div>

            <div className="studio-hero-presets">
              <div className="studio-hero-presets__heading"><span>{ui("封面样式预设", "カバースタイル")}</span><small>{ui("切换后可在右侧实时预览中查看完整效果。", "切り替え後、右側のライブプレビューで全体を確認できます。")}</small></div>
              <div className="studio-hero-preset-grid" role="radiogroup" aria-label={ui("首页封面样式", "ホームカバースタイル")}>
                {presetOptions.map((preset) => {
                  const selected = heroPreset === preset.id;
                  return (
                    <button type="button" role="radio" aria-checked={selected} className={selected ? "is-selected" : ""} onClick={() => updateSite("heroCoverPreset", preset.id)} key={preset.id}>
                      <HeroCoverPresetPreview preset={preset.id} src={heroPhoto?.thumbSrc || heroPhoto?.src} />
                      <span><b>{preset.label}</b><small>{preset.hint}</small></span>
                      {selected && <em><Check size={12} weight="bold" /></em>}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </StudioCard>

        <StudioCard eyebrow="COPY" title={ui("多语言内容", "多言語コンテンツ")} description={ui("切换语言后只编辑当前语言，不再同时面对三列表单。", "言語を切り替え、選択中の言語だけを編集します。")} className="studio-site-copy-card">
          <LanguageTabs value={language} onChange={setLanguage} />
          <div className="studio-copy-workspace">
            <section>
              <h3>{ui("首页封面", "ホームカバー")}</h3>
              <div className="studio-form-grid studio-form-grid--single">
                {heroFields.eyebrow && <Field label={ui("眉题", "アイブロウ")} value={draft.site[heroFields.eyebrow] || ""} onChange={(value) => updateSite(heroFields.eyebrow, value)} />}
                <Field label={ui("主标题", "メインタイトル")} value={draft.site[heroFields.title] || ""} onChange={(value) => updateSite(heroFields.title, value)} />
                <Field label={ui("入口按钮", "入口ボタン")} value={draft.site[heroFields.action] || ""} onChange={(value) => updateSite(heroFields.action, value)} />
              </div>
            </section>
            <section>
              <h3>{ui("作者与页脚", "作者とフッター")}</h3>
              <div className="studio-form-grid studio-form-grid--single">
                {language === "ja" && <Field label={ui("作者名称（共用）", "作者名（共通）")} value={draft.site.aboutName} onChange={(value) => updateSite("aboutName", value)} />}
                {aboutFields.label && <Field label={ui("关于标签", "紹介ラベル")} value={draft.site[aboutFields.label] || ""} onChange={(value) => updateSite(aboutFields.label, value)} />}
                {aboutFields.lead && <Field label={ui("作者短句", "作者の短文")} value={draft.site[aboutFields.lead] || ""} onChange={(value) => updateSite(aboutFields.lead, value)} />}
                <Field label={ui("作者介绍", "作者紹介")} value={draft.site[aboutFields.body] || ""} onChange={(value) => updateSite(aboutFields.body, value)} multiline />
                {aboutFields.footer && <Field label={ui("页脚文字", "フッター文言")} value={draft.site[aboutFields.footer] || ""} onChange={(value) => updateSite(aboutFields.footer, value)} />}
              </div>
            </section>
          </div>
        </StudioCard>
      </div>
      {coverPickerOpen && <CoverPhotoPicker photos={draft.photos} value={heroPhoto?.id || ""} publicNumberMap={publicNumberMap} onSelect={(photoId) => updateSite("heroPhotoId", photoId)} onClose={() => setCoverPickerOpen(false)} />}
    </div>
  );
}

function CoverPhotoPicker({ photos, value, publicNumberMap, onSelect, onClose }) {
  const { ui } = useStudioUi();
  const [query, setQuery] = useState("");
  const searchRef = useRef(null);
  const selectedRef = useRef(null);
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const visiblePhotos = useMemo(() => {
    if (!normalizedQuery) return photos;
    return photos.filter((photo) => {
      const publicNumber = studioPublicNumberLabel(publicNumberMap.get(photo.id));
      return [photo.id, publicNumber, photo.zh, photo.ja, photo.en, photo.src]
        .some((item) => String(item || "").toLocaleLowerCase().includes(normalizedQuery));
    });
  }, [normalizedQuery, photos, publicNumberMap]);

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    const frame = requestAnimationFrame(() => {
      searchRef.current?.focus({ preventScroll: true });
      selectedRef.current?.scrollIntoView({ block: "nearest" });
    });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);

  return (
    <div className="studio-cover-picker" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="studio-cover-picker__dialog" role="dialog" aria-modal="true" aria-labelledby="studio-cover-picker-title">
        <header>
          <div><span>COVER PHOTO</span><h2 id="studio-cover-picker-title">{ui("选择封面照片", "カバー写真を選択")}</h2></div>
          <button type="button" onClick={onClose} aria-label={ui("关闭", "閉じる")}><X size={18} /></button>
        </header>
        <label className="studio-cover-picker__search">
          <MagnifyingGlass size={16} />
          <input ref={searchRef} value={query} onChange={(event) => setQuery(event.target.value)} placeholder={ui("搜索名称、公开编号或索引", "名前・公開番号・索引で検索")} />
          <span>{visiblePhotos.length} / {photos.length}</span>
        </label>
        <div className="studio-cover-picker__grid">
          {visiblePhotos.map((photo) => {
            const isSelected = photo.id === value;
            const publicNumber = studioPublicNumberLabel(publicNumberMap.get(photo.id));
            const title = photo.zh || photo.ja || photo.en || ui("未命名", "名称未設定");
            return (
              <button
                className={isSelected ? "is-selected" : ""}
                type="button"
                ref={isSelected ? selectedRef : undefined}
                aria-pressed={isSelected}
                onClick={() => { onSelect(photo.id); onClose(); }}
                key={photo.id}
              >
                <span className="studio-cover-picker__thumb">
                  <img src={photo.thumbSrc || photo.src} alt="" loading="lazy" />
                  <i>{ui("公开", "公開")} {publicNumber}</i>
                  {isSelected && <em><Check size={14} weight="bold" /></em>}
                </span>
                <span className="studio-cover-picker__copy"><b>{title}</b><small>{ui("索引", "索引")} {photo.id}</small></span>
              </button>
            );
          })}
          {!visiblePhotos.length && <div className="studio-cover-picker__empty"><MagnifyingGlass size={24} weight="thin" /><span>{ui("没有找到匹配的照片", "該当する写真がありません")}</span></div>}
        </div>
      </section>
    </div>
  );
}

function CollectionPanel({ draft, selectedId, mutate, setView, setSelectedExhibitId }) {
  const { ui } = useStudioUi();
  const [language, setLanguage] = useState("zh");
  const [coverPickerOpen, setCoverPickerOpen] = useState(false);
  const collection = draft.collections.find((item) => item.id === selectedId) || draft.collections[0];
  const update = (key, value) => mutate((next) => {
    const target = next.collections.find((item) => item.id === collection.id);
    target[key] = value;
  });
  const usedPhotoIds = chapterPhotoIds(collection);
  const placements = collection.exhibits.reduce((total, exhibit) => total + exhibit.works.length, 0);
  const cover = draft.photos.find((photo) => photo.id === collection.coverPhotoId) || draft.photos[0];
  const publicNumberMap = useMemo(() => studioPublicNumberMap(draft), [draft.collections, draft.photos]);

  const languageFields = {
    ja: { title: "titleJa", status: "statusLabelJa", intro: "introJa" },
    zh: { title: "titleZh", status: "statusLabelZh", intro: "introZh" },
    en: { title: "titleEn", status: "statusLabelEn" },
  }[language];

  const addExhibit = () => {
    const id = `chapter-${Date.now()}`;
    mutate((next) => {
      const target = next.collections.find((item) => item.id === collection.id);
      target.exhibits.push({ id, type: "auto", ja: "新しい章", zh: "新的章节", en: "NEW CHAPTER", works: [], mark: "square", noteJa: "", noteZh: "", noteEn: "" });
    });
    setSelectedExhibitId(id);
    setView("chapter");
  };

  const removeCollection = () => {
    if (draft.collections.length === 1 || !window.confirm(ui(`删除分类“${collection.titleJa}”？照片文件不会被删除。`, `作品集「${collection.titleJa}」を削除しますか？ 写真ファイルは削除されません。`))) return;
    mutate((next) => {
      const fallback = next.collections.find((item) => item.id !== collection.id);
      next.collections = next.collections.filter((item) => item.id !== collection.id);
      if (next.site.defaultCollectionId === collection.id) next.site.defaultCollectionId = fallback.id;
    });
  };


  return (
    <div className="studio-panel-content">
      <PanelHeading eyebrow="COLLECTION" title={collection.titleJa.replace(/\n/g, " ")} description={ui("分类只负责页面信息和章节结构；所有章节都从同一个全局照片资料库取图。", "作品集ではページ情報と章構成を管理します。すべての章は共通の写真ライブラリから写真を使用します。")} action={<StatusPill status={collection.status} />} />

      <div className="studio-collection-hero">
        <div className="studio-collection-cover">
          <img src={cover?.src || cover?.thumbSrc} alt="" />
          <div className="studio-collection-cover__control">
            <span>{ui("封面照片", "カバー写真")}</span>
            <button className="studio-collection-cover__button" type="button" onClick={() => setCoverPickerOpen(true)}>
              <span><b>{ui("公开", "公開")} {studioPublicNumberLabel(publicNumberMap.get(cover?.id))} · {ui("索引", "索引")} {cover?.id || "—"}</b><small>{cover?.zh || cover?.ja || cover?.en || ui("未命名", "名称未設定")}</small></span>
              <CaretDown size={14} />
            </button>
          </div>
        </div>
        <div className="studio-collection-summary"><span>COLLECTION</span><h2>{collection.titleJa.replace(/\n/g, " ")}</h2><p>{collection.titleEn}</p><dl><div><dt>USED PHOTOS</dt><dd>{usedPhotoIds.length}</dd></div><div><dt>CHAPTERS</dt><dd>{collection.exhibits.length}</dd></div><div><dt>PLACEMENTS</dt><dd>{placements}</dd></div></dl></div>
      </div>

      <div className="studio-page-grid studio-page-grid--collection">
        <StudioCard eyebrow="PUBLISH" title={ui("发布与版式", "公開とレイアウト")} description={ui("这里只保留会直接影响公开页面的设置。", "公開ページに直接影響する設定だけをまとめています。")}>
          <div className="studio-form-grid studio-form-grid--single">
            <SelectField label={ui("公开状态", "公開状態")} value={collection.status} onChange={(value) => update("status", value)}><option value="published">{ui("公开", "公開")}</option><option value="draft">{ui("草稿", "下書き")}</option></SelectField>
            <SelectField label={ui("照片尺寸与留白", "写真サイズと余白")} value={collection.density} onChange={(value) => update("density", value)}><option value="air">{ui("余白 · 图片更小", "余白 · 写真を小さく")}</option><option value="standard">{ui("标准 · 推荐", "標準 · 推奨")}</option><option value="record">{ui("记录 · 更紧凑", "記録 · より密に")}</option></SelectField>
            <Field label={ui("分类标识", "作品集識別子")} value={collection.focus || ""} onChange={(value) => update("focus", value)} hint={ui("例如 STREET / MEMORY", "例：STREET / MEMORY")} />
            <Field label={ui("章节眉题", "章のアイブロウ")} value={collection.eyebrow} onChange={(value) => update("eyebrow", value)} />
          </div>
        </StudioCard>

        <StudioCard eyebrow="COPY" title={ui("分类文字", "作品集テキスト")} description={ui("一次只编辑一种语言。", "一度に1つの言語を編集します。")} className="studio-card--wide">
          <LanguageTabs value={language} onChange={setLanguage} />
          <div className="studio-form-grid studio-form-grid--single studio-form-grid--comfortable">
            <Field label={ui("分类名称", "作品集名")} value={collection[languageFields.title] || ""} onChange={(value) => update(languageFields.title, value)} hint={ui("换行可控制公开页面标题断行", "改行で公開ページのタイトル折返しを調整できます")} />
            <Field label={ui("档案状态", "アーカイブ状態")} value={collection[languageFields.status] || ""} onChange={(value) => update(languageFields.status, value)} />
            {languageFields.intro ? <Field label={ui("照片集介绍", "作品集紹介")} value={collection[languageFields.intro] || ""} onChange={(value) => update(languageFields.intro, value)} multiline /> : <p className="studio-field-note">{ui("当前公开页面没有单独的英文介绍字段；英文标题与状态会继续显示。", "現在の公開ページには英語紹介の専用欄がありません。英語タイトルと状態は引き続き表示されます。")}</p>}
          </div>
        </StudioCard>

        <StudioCard eyebrow="CHAPTERS" title={ui("章节", "章")} description={ui("点击某一章后进入独立编排界面。", "章を選ぶと専用の編集画面に移動します。")} className="studio-card--full-span" action={<button className="studio-button studio-button--secondary" type="button" onClick={addExhibit}><Plus size={16} /> {ui("新建章节", "章を追加")}</button>}>
          <div className="studio-chapter-cards">
            {collection.exhibits.map((exhibit, index) => (
              <button type="button" onClick={() => { setSelectedExhibitId(exhibit.id); setView("chapter"); }} key={exhibit.id}>
                <span>{String(index + 1).padStart(2, "0")}</span><div><b>{exhibit.ja}</b><small>{exhibit.en}</small></div><em>{exhibit.works.length} {ui("张", "枚")}</em>
              </button>
            ))}
            {!collection.exhibits.length && <div className="studio-empty-inline"><Layout size={24} weight="thin" /><span>{ui("还没有章节，先建立第一章。", "章がありません。最初の章を作成してください。")}</span></div>}
          </div>
        </StudioCard>
      </div>

      <div className="studio-danger-row"><button type="button" onClick={removeCollection} disabled={draft.collections.length === 1}><Trash size={15} /> {ui("删除这个分类", "この作品集を削除")}</button></div>
      {coverPickerOpen && <CoverPhotoPicker photos={draft.photos} value={collection.coverPhotoId} publicNumberMap={publicNumberMap} onSelect={(photoId) => update("coverPhotoId", photoId)} onClose={() => setCoverPickerOpen(false)} />}
    </div>
  );
}

function trimExifText(value) {
  return String(value || "").replace(/\0+$/g, "").trim();
}

function formatExifNumber(value, maximumFractionDigits = 2) {
  if (!Number.isFinite(value)) return "";
  return new Intl.NumberFormat("en-US", { maximumFractionDigits, useGrouping: false }).format(value);
}

function formatExifDateTime(value) {
  const match = /^(\d{4}):(\d{2}):(\d{2})(?:\s+(\d{2}):(\d{2})(?::\d{2})?)?/.exec(trimExifText(value));
  if (!match) return { date: "", capturedAt: "" };
  const [, year, month, day, hour, minute] = match;
  return {
    date: `${day}.${month}.${year}`,
    capturedAt: hour && minute ? `${day}.${month}.${year} / ${hour}:${minute}` : `${day}.${month}.${year}`,
  };
}

function formatExifShutter(rational) {
  if (!rational || !Number.isFinite(rational.value) || rational.value <= 0) return "";
  if (rational.numerator === 1 && rational.denominator > 1) return `1/${rational.denominator} s`;
  if (rational.value < 1) return `1/${Math.max(1, Math.round(1 / rational.value))} s`;
  return `${formatExifNumber(rational.value, 2)} s`;
}

function exifCoordinate(parts, reference) {
  if (!Array.isArray(parts) || parts.length < 3) return "";
  const values = parts.slice(0, 3).map((part) => Number(part?.value));
  if (values.some((value) => !Number.isFinite(value))) return "";
  let coordinate = values[0] + values[1] / 60 + values[2] / 3600;
  if (/^[SW]$/i.test(String(reference || "").trim())) coordinate *= -1;
  return Number(coordinate.toFixed(6));
}

async function readPhotoFileMetadata(file, bitmap) {
  const fallback = {
    date: inputDate(file.lastModified),
    capturedAt: "",
    camera: "",
    focal35: "",
    focal: "",
    aperture: "",
    shutter: "",
    iso: "",
    dimensions: `${bitmap.width} × ${bitmap.height}`,
    shape: bitmap.width / bitmap.height > 1.15 ? "landscape" : bitmap.width / bitmap.height < 0.86 ? "portrait" : "square",
    latitude: "",
    longitude: "",
  };

  if (!/jpe?g/i.test(file.type) && !/\.jpe?g$/i.test(file.name)) return fallback;

  try {
    const buffer = await file.arrayBuffer();
    const view = new DataView(buffer);
    if (view.byteLength < 12 || view.getUint16(0, false) !== 0xffd8) return fallback;

    let segmentOffset = 2;
    let tiffOffset = -1;
    while (segmentOffset + 4 <= view.byteLength) {
      if (view.getUint8(segmentOffset) !== 0xff) {
        segmentOffset += 1;
        continue;
      }
      const markerValue = view.getUint16(segmentOffset, false);
      segmentOffset += 2;
      if (markerValue === 0xffd9 || markerValue === 0xffda) break;
      if (segmentOffset + 2 > view.byteLength) break;
      const segmentLength = view.getUint16(segmentOffset, false);
      if (segmentLength < 2 || segmentOffset + segmentLength > view.byteLength) break;
      const payloadOffset = segmentOffset + 2;
      const isExif = markerValue === 0xffe1
        && payloadOffset + 6 <= view.byteLength
        && view.getUint32(payloadOffset, false) === 0x45786966
        && view.getUint16(payloadOffset + 4, false) === 0;
      if (isExif) {
        tiffOffset = payloadOffset + 6;
        break;
      }
      segmentOffset += segmentLength;
    }

    if (tiffOffset < 0 || tiffOffset + 8 > view.byteLength) return fallback;
    const endianMark = view.getUint16(tiffOffset, false);
    const littleEndian = endianMark === 0x4949;
    if (!littleEndian && endianMark !== 0x4d4d) return fallback;

    const getUint16 = (offset) => view.getUint16(offset, littleEndian);
    const getUint32 = (offset) => view.getUint32(offset, littleEndian);
    const typeSizes = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };

    const readEntryValue = (entryOffset) => {
      if (entryOffset + 12 > view.byteLength) return null;
      const type = getUint16(entryOffset + 2);
      const count = getUint32(entryOffset + 4);
      const byteSize = (typeSizes[type] || 0) * count;
      if (!byteSize) return null;
      const valueOffset = byteSize <= 4 ? entryOffset + 8 : tiffOffset + getUint32(entryOffset + 8);
      if (valueOffset < 0 || valueOffset + byteSize > view.byteLength) return null;

      if (type === 2) {
        const bytes = new Uint8Array(buffer, valueOffset, Math.max(0, count - 1));
        return trimExifText(new TextDecoder("ascii").decode(bytes));
      }
      if (type === 3) return getUint16(valueOffset);
      if (type === 4) return getUint32(valueOffset);
      if (type === 9) return view.getInt32(valueOffset, littleEndian);
      if (type === 5 || type === 10) {
        const signed = type === 10;
        const readRational = (offset) => {
          const numerator = signed ? view.getInt32(offset, littleEndian) : getUint32(offset);
          const denominator = signed ? view.getInt32(offset + 4, littleEndian) : getUint32(offset + 4);
          return { numerator, denominator, value: denominator ? numerator / denominator : NaN };
        };
        if (count === 1) return readRational(valueOffset);
        return Array.from({ length: count }, (_, index) => readRational(valueOffset + index * 8));
      }
      return view.getUint8(valueOffset);
    };

    const readIfd = (relativeOffset) => {
      const result = new Map();
      const ifdOffset = tiffOffset + Number(relativeOffset || 0);
      if (ifdOffset < 0 || ifdOffset + 2 > view.byteLength) return result;
      const count = getUint16(ifdOffset);
      for (let index = 0; index < count; index += 1) {
        const entryOffset = ifdOffset + 2 + index * 12;
        if (entryOffset + 12 > view.byteLength) break;
        result.set(getUint16(entryOffset), readEntryValue(entryOffset));
      }
      return result;
    };

    const ifd0 = readIfd(getUint32(tiffOffset + 4));
    const exifPointer = ifd0.get(0x8769);
    const gpsPointer = ifd0.get(0x8825);
    const exif = Number.isFinite(exifPointer) ? readIfd(exifPointer) : new Map();
    const gps = Number.isFinite(gpsPointer) ? readIfd(gpsPointer) : new Map();
    const dateTime = formatExifDateTime(exif.get(0x9003) || exif.get(0x9004) || ifd0.get(0x0132));
    const make = trimExifText(ifd0.get(0x010f));
    const model = trimExifText(ifd0.get(0x0110));
    const camera = model
      ? (make && !model.toLocaleLowerCase().includes(make.toLocaleLowerCase()) ? `${make} ${model}` : model)
      : make;
    const focalValue = exif.get(0x920a);
    const apertureValue = exif.get(0x829d);
    const exposureValue = exif.get(0x829a);
    const isoValue = exif.get(0x8827);
    const focal35Value = exif.get(0xa405);
    const widthValue = exif.get(0xa002) || ifd0.get(0x0100);
    const heightValue = exif.get(0xa003) || ifd0.get(0x0101);
    const latitude = exifCoordinate(gps.get(0x0002), gps.get(0x0001));
    const longitude = exifCoordinate(gps.get(0x0004), gps.get(0x0003));

    return {
      ...fallback,
      date: dateTime.date || fallback.date,
      capturedAt: dateTime.capturedAt,
      camera,
      focal35: Number.isFinite(focal35Value) && focal35Value > 0 ? `${Math.round(focal35Value)} mm` : "",
      focal: focalValue && Number.isFinite(focalValue.value) ? `${formatExifNumber(focalValue.value, 2)} mm` : "",
      aperture: apertureValue && Number.isFinite(apertureValue.value) ? `f/${formatExifNumber(apertureValue.value, 1)}` : "",
      shutter: formatExifShutter(exposureValue),
      iso: Number.isFinite(isoValue) && isoValue > 0 ? `ISO ${isoValue}` : "",
      dimensions: Number.isFinite(widthValue) && Number.isFinite(heightValue) ? `${widthValue} × ${heightValue}` : fallback.dimensions,
      latitude,
      longitude,
    };
  } catch {
    return fallback;
  }
}

async function canvasDataUrl(bitmap, maxSide, quality) {
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) throw new Error("浏览器无法创建图片画布");
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return { data: canvas.toDataURL("image/webp", quality), width: canvas.width, height: canvas.height };
}

async function imageAssetDataUrl(file, { maxSide = 1200, outputType = "image/webp", quality = 0.9, square = false } = {}) {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d", { alpha: true });
    if (!context) throw new Error("浏览器无法创建图片画布");

    if (square) {
      const sourceScale = Math.min(1, 2048 / Math.max(bitmap.width, bitmap.height));
      const sourceCanvas = document.createElement("canvas");
      sourceCanvas.width = Math.max(1, Math.round(bitmap.width * sourceScale));
      sourceCanvas.height = Math.max(1, Math.round(bitmap.height * sourceScale));
      const sourceContext = sourceCanvas.getContext("2d", { alpha: true });
      if (!sourceContext) throw new Error("浏览器无法读取图标画布");
      sourceContext.drawImage(bitmap, 0, 0, sourceCanvas.width, sourceCanvas.height);

      let cropX = 0;
      let cropY = 0;
      let cropWidth = sourceCanvas.width;
      let cropHeight = sourceCanvas.height;
      const pixels = sourceContext.getImageData(0, 0, sourceCanvas.width, sourceCanvas.height).data;
      let left = sourceCanvas.width;
      let top = sourceCanvas.height;
      let right = -1;
      let bottom = -1;
      for (let y = 0; y < sourceCanvas.height; y += 1) {
        for (let x = 0; x < sourceCanvas.width; x += 1) {
          if (pixels[(y * sourceCanvas.width + x) * 4 + 3] < 8) continue;
          if (x < left) left = x;
          if (x > right) right = x;
          if (y < top) top = y;
          if (y > bottom) bottom = y;
        }
      }
      if (right >= left && bottom >= top) {
        const cropPadding = Math.max(2, Math.round(Math.max(right - left + 1, bottom - top + 1) * 0.04));
        cropX = Math.max(0, left - cropPadding);
        cropY = Math.max(0, top - cropPadding);
        cropWidth = Math.min(sourceCanvas.width - cropX, right - left + 1 + cropPadding * 2);
        cropHeight = Math.min(sourceCanvas.height - cropY, bottom - top + 1 + cropPadding * 2);
      }

      canvas.width = maxSide;
      canvas.height = maxSide;
      const available = maxSide * 0.86;
      const scale = Math.min(available / cropWidth, available / cropHeight);
      const width = Math.max(1, Math.round(cropWidth * scale));
      const height = Math.max(1, Math.round(cropHeight * scale));
      context.clearRect(0, 0, maxSide, maxSide);
      context.drawImage(sourceCanvas, cropX, cropY, cropWidth, cropHeight, Math.round((maxSide - width) / 2), Math.round((maxSide - height) / 2), width, height);
    } else {
      const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    }

    return canvas.toDataURL(outputType, quality);
  } finally {
    bitmap.close();
  }
}

function PhotosPanel({ draft, selectedPhotoId, setSelectedPhotoId, mutate }) {
  const { ui } = useStudioUi();
  const [uploading, setUploading] = useState(false);
  const [libraryQuery, setLibraryQuery] = useState("");
  const [selectedPhotoIds, setSelectedPhotoIds] = useState([]);
  const [targetChapterKey, setTargetChapterKey] = useState("");
  const [sortMode, setSortMode] = useState("import-newest");
  const [gridDensity, setGridDensity] = useState("comfortable");
  const [inspectorTab, setInspectorTab] = useState("content");
  const [editLanguage, setEditLanguage] = useState("zh");
  const [dragActive, setDragActive] = useState(false);
  const [metadataReading, setMetadataReading] = useState(false);

  const selected = draft.photos.find((photo) => photo.id === selectedPhotoId) || draft.photos[0] || null;
  const publicNumberMap = useMemo(() => studioPublicNumberMap(draft), [draft.collections, draft.photos]);
  const selectedPublicNumber = selected ? publicNumberMap.get(selected.id) : "";
  const chapterKeys = useMemo(() => draft.collections.flatMap((collection) =>
    collection.exhibits.map((exhibit) => chapterKey(collection.id, exhibit.id))), [draft.collections]);

  useEffect(() => {
    if (chapterKeys.includes(targetChapterKey)) return;
    setTargetChapterKey(chapterKeys[0] || "");
  }, [chapterKeys, targetChapterKey]);

  const visiblePhotos = useMemo(() => {
    const query = libraryQuery.trim().toLocaleLowerCase();
    const importOrder = new Map(draft.photos.map((photo, index) => [photo.id, index]));
    const importTime = (photo) => {
      const timestamp = Date.parse(photo.importedAt || photo.createdAt || "");
      return Number.isFinite(timestamp) ? timestamp : importOrder.get(photo.id) ?? 0;
    };
    const filtered = draft.photos.filter((photo) => {
      if (!query) return true;
      return [photo.id, photo.ja, photo.zh, photo.en, photo.descriptionJa, photo.descriptionZh, photo.descriptionEn, photo.locationZh, photo.locationJa, photo.locationEn, photo.date, ...(photo.tags || [])]
        .some((value) => String(value || "").toLocaleLowerCase().includes(query));
    });

    return [...filtered].sort((left, right) => {
      if (sortMode === "oldest") return parsePhotoDate(left.date) - parsePhotoDate(right.date) || String(left.id).localeCompare(String(right.id), undefined, { numeric: true });
      if (sortMode === "import-newest") return importTime(right) - importTime(left) || String(right.id).localeCompare(String(left.id), undefined, { numeric: true });
      if (sortMode === "import-oldest") return importTime(left) - importTime(right) || String(left.id).localeCompare(String(right.id), undefined, { numeric: true });
      if (sortMode === "id") return String(left.id).localeCompare(String(right.id), undefined, { numeric: true });
      if (sortMode === "public-number") {
        const leftPublicNumber = Number.parseInt(publicNumberMap.get(left.id) || "", 10);
        const rightPublicNumber = Number.parseInt(publicNumberMap.get(right.id) || "", 10);
        const leftHasPublicNumber = Number.isFinite(leftPublicNumber);
        const rightHasPublicNumber = Number.isFinite(rightPublicNumber);
        if (leftHasPublicNumber && rightHasPublicNumber) return leftPublicNumber - rightPublicNumber;
        if (leftHasPublicNumber) return -1;
        if (rightHasPublicNumber) return 1;
        return importTime(right) - importTime(left) || String(right.id).localeCompare(String(left.id), undefined, { numeric: true });
      }
      if (sortMode === "title") return String(left.zh || left.ja || left.en || left.id).localeCompare(String(right.zh || right.ja || right.en || right.id), "zh-CN");
      return parsePhotoDate(right.date) - parsePhotoDate(left.date) || String(right.id).localeCompare(String(left.id), undefined, { numeric: true });
    });
  }, [draft.photos, libraryQuery, publicNumberMap, sortMode]);

  const selectedVisibleIndex = selected ? visiblePhotos.findIndex((photo) => photo.id === selected.id) : -1;
  const allVisibleSelected = visiblePhotos.length > 0 && visiblePhotos.every((photo) => selectedPhotoIds.includes(photo.id));


  const togglePhotoSelection = (photoId) => setSelectedPhotoIds((current) => current.includes(photoId)
    ? current.filter((id) => id !== photoId)
    : [...current, photoId]);

  const toggleVisibleSelection = () => setSelectedPhotoIds((current) => {
    const visibleIds = visiblePhotos.map((photo) => photo.id);
    if (visibleIds.every((photoId) => current.includes(photoId))) return current.filter((photoId) => !visibleIds.includes(photoId));
    return [...new Set([...current, ...visibleIds])];
  });

  const selectAdjacentPhoto = (direction) => {
    if (!visiblePhotos.length) return;
    const currentIndex = selectedVisibleIndex >= 0 ? selectedVisibleIndex : 0;
    const nextIndex = (currentIndex + direction + visiblePhotos.length) % visiblePhotos.length;
    setSelectedPhotoId(visiblePhotos[nextIndex].id);
  };

  const updatePhoto = (key, value) => {
    if (!selected) return;
    mutate((next) => {
      const photo = next.photos.find((item) => item.id === selected.id);
      if (photo) photo[key] = value;
    });
  };


  const placePhotoIds = (photoIds) => {
    if (!targetChapterKey || !photoIds.length) return;
    const target = parseChapterKey(targetChapterKey);
    mutate((next) => {
      const collection = next.collections.find((item) => item.id === target.collectionId);
      const exhibit = collection?.exhibits.find((item) => item.id === target.exhibitId);
      if (exhibit) exhibit.works = [...new Set([...exhibit.works, ...photoIds])];
    });
  };

  const deletePhotoIds = (photoIds) => {
    const uniqueIds = [...new Set(photoIds)].filter((photoId) => draft.photos.some((photo) => photo.id === photoId));
    if (!uniqueIds.length) return;
    const photoTitle = draft.photos.find((photo) => photo.id === uniqueIds[0])?.ja
      || draft.photos.find((photo) => photo.id === uniqueIds[0])?.zh
      || draft.photos.find((photo) => photo.id === uniqueIds[0])?.en
      || ui("未命名", "無題");
    const label = uniqueIds.length === 1
      ? ui(`照片 ${uniqueIds[0]}“${photoTitle}”`, `写真 ${uniqueIds[0]}「${photoTitle}」`)
      : ui(`${uniqueIds.length} 张照片`, `${uniqueIds.length}枚の写真`);
    if (!window.confirm(ui(
      `删除${label}？

这些照片会从资料库、所有分类和章节中移除。章节本身会保留，磁盘中的原始照片文件不会删除。`,
      `${label}を削除しますか？

写真はライブラリ、すべての作品集と章から取り除かれます。章自体とディスク上の元画像は削除されません。`,
    ))) return;

    const deleted = new Set(uniqueIds);
    const fallbackPhoto = visiblePhotos.find((photo) => !deleted.has(photo.id)) || draft.photos.find((photo) => !deleted.has(photo.id));
    mutate((next) => {
      next.photos = next.photos.filter((photo) => !deleted.has(photo.id));
      const fallbackGlobalId = next.photos[0]?.id || "";
      for (const target of next.collections) {
        target.photoIds = target.photoIds.filter((photoId) => !deleted.has(photoId));
        for (const exhibit of target.exhibits) exhibit.works = exhibit.works.filter((photoId) => !deleted.has(photoId));
        if (deleted.has(target.coverPhotoId)) target.coverPhotoId = chapterPhotoIds(target)[0] || fallbackGlobalId;
      }
    });
    setSelectedPhotoIds([]);
    setSelectedPhotoId(fallbackPhoto?.id || "");
  };

  const deletePhoto = () => {
    if (selected) deletePhotoIds([selected.id]);
  };

  const refreshSelectedMetadata = async (file) => {
    if (!selected || !file) return;
    setMetadataReading(true);
    let bitmap = null;
    try {
      bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      const metadata = await readPhotoFileMetadata(file, bitmap);
      mutate((next) => {
        const photo = next.photos.find((item) => item.id === selected.id);
        if (!photo) return;
        for (const key of ["date", "capturedAt", "camera", "focal35", "focal", "aperture", "shutter", "iso", "dimensions", "shape", "latitude", "longitude"]) {
          if (metadata[key] !== "" && metadata[key] !== null && metadata[key] !== undefined) photo[key] = metadata[key];
        }
      });
    } catch (error) {
      window.alert(ui(`读取照片信息失败：${error.message}`, `写真情報の読み取りに失敗しました：${error.message}`));
    } finally {
      bitmap?.close();
      setMetadataReading(false);
    }
  };

  const uploadFiles = async (files) => {
    const imageFiles = files.filter((file) => file.type.startsWith("image/"));
    if (!imageFiles.length || uploading) return;
    setUploading(true);

    const additions = [];
    const failures = [];
    let nextNumber = Math.max(0, ...draft.photos.map((photo) => Number(photo.id)).filter(Number.isFinite)) + 1;

    try {
      for (const file of imageFiles) {
        let bitmap = null;
        const id = String(nextNumber++).padStart(2, "0");
        try {
          bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
          const fileMetadata = await readPhotoFileMetadata(file, bitmap);
          const display = await canvasDataUrl(bitmap, 2400, 0.88);
          const thumb = await canvasDataUrl(bitmap, 520, 0.8);
          const response = await fetch("/__studio/upload", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id, display: display.data, thumbnail: thumb.data }),
          });
          if (!response.ok) throw new Error(await response.text());

          const stored = await response.json();
          const date = fileMetadata.date || inputDate(file.lastModified);
          additions.push({
            id: stored.id,
            src: stored.src,
            thumbSrc: stored.thumbSrc,
            ja: file.name.replace(/\.[^.]+$/, ""),
            zh: file.name.replace(/\.[^.]+$/, ""),
            en: "",
            descriptionJa: "",
            descriptionZh: "",
            descriptionEn: "",
            date,
            shape: fileMetadata.shape,
            alt: "",
            capturedAt: fileMetadata.capturedAt,
            camera: fileMetadata.camera,
            focal35: fileMetadata.focal35,
            focal: fileMetadata.focal,
            aperture: fileMetadata.aperture,
            shutter: fileMetadata.shutter,
            iso: fileMetadata.iso,
            dimensions: fileMetadata.dimensions,
            latitude: fileMetadata.latitude,
            longitude: fileMetadata.longitude,
            locationZh: "",
            locationJa: "",
            locationEn: "",
            tags: [],
            importedAt: new Date().toISOString(),
          });
        } catch (error) {
          failures.push({ file: file.name, message: error instanceof Error ? error.message : String(error) });
        } finally {
          bitmap?.close();
        }
      }

      if (additions.length) {
        mutate((next) => {
          next.photos.push(...additions);
        });
        setSelectedPhotoId(additions[0].id);
        setSelectedPhotoIds(additions.map((photo) => photo.id));
      }

      if (failures.length) {
        const details = failures.slice(0, 4).map(({ file, message }) => `${file}: ${message}`).join("\n");
        const remaining = failures.length > 4 ? `\n… +${failures.length - 4}` : "";
        window.alert(ui(
          `${additions.length} 张照片导入成功，${failures.length} 张失败。\n${details}${remaining}`,
          `${additions.length}枚を読み込み、${failures.length}枚に失敗しました。\n${details}${remaining}`,
        ));
      }
    } finally {
      setUploading(false);
      setDragActive(false);
    }
  };

  const languageField = {
    ja: ["ja", "descriptionJa", "locationJa", ui("日文标题", "日本語タイトル"), ui("日文描述", "日本語説明"), ui("日文地点名称", "日本語の撮影場所")],
    zh: ["zh", "descriptionZh", "locationZh", ui("中文标题", "中国語タイトル"), ui("中文描述", "中国語説明"), ui("中文地点名称", "中国語の撮影場所")],
    en: ["en", "descriptionEn", "locationEn", ui("英文标题", "英語タイトル"), ui("英文描述", "英語説明"), ui("英文地点名称", "英語の撮影場所")],
  }[editLanguage];


  return (
    <div className="studio-panel-content studio-photo-panel">
      <PanelHeading
        eyebrow="PHOTO LIBRARY"
        title={ui("照片资料库", "写真ライブラリ")}
        description={ui("统一浏览和编辑全部照片。资料库不属于任何分类，每个章节都可以直接使用这里的任意照片。", "すべての写真を一元的に閲覧・編集します。ライブラリは特定の作品集に属さず、どの章からでも使用できます。")}
        action={
          <div className="photo-library-actions">
            <label className={`studio-button studio-button--secondary ${uploading ? "is-disabled" : ""}`}>
              <UploadSimple size={17} /> {uploading ? ui("正在处理…", "処理中…") : ui("导入照片", "写真を読み込む")}
              <input type="file" accept="image/jpeg,image/png,image/webp" multiple hidden disabled={uploading} onChange={(event) => { const selectedFiles = [...event.target.files]; event.target.value = ""; void uploadFiles(selectedFiles); }} />
            </label>
          </div>
        }
      />

      <section className="asset-library" onDragOver={(event) => { event.preventDefault(); setDragActive(true); }} onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setDragActive(false); }} onDrop={(event) => { event.preventDefault(); setDragActive(false); uploadFiles([...event.dataTransfer.files]); }}>
        <header className="asset-commandbar">
          <div className="asset-library-heading">
            <span>ALL PHOTOS</span>
            <strong>{ui("全部照片", "すべての写真")}</strong>
            <b>{draft.photos.length}</b>
          </div>

          <div className="asset-commandbar__tools">
            <label className="asset-search"><MagnifyingGlass size={16} /><input value={libraryQuery} onChange={(event) => setLibraryQuery(event.target.value)} placeholder={ui("搜索编号、标题、描述、标签…", "番号・タイトル・説明・タグを検索…")} />{libraryQuery && <button type="button" onClick={() => setLibraryQuery("")} aria-label={ui("清空搜索", "検索をクリア")}><X size={13} /></button>}</label>
            <select className="asset-sort" value={sortMode} onChange={(event) => setSortMode(event.target.value)} aria-label={ui("照片排序", "写真の並び順")}>
              <option value="newest">{ui("拍摄时间 · 新到旧", "撮影日時 · 新しい順")}</option>
              <option value="oldest">{ui("拍摄时间 · 旧到新", "撮影日時 · 古い順")}</option>
              <option value="import-newest">{ui("导入时间 · 新到旧", "読み込み日時 · 新しい順")}</option>
              <option value="import-oldest">{ui("导入时间 · 旧到新", "読み込み日時 · 古い順")}</option>
              <option value="public-number">{ui("公开编号顺序", "公開番号順")}</option>
              <option value="id">{ui("内部索引顺序", "内部索引順")}</option>
              <option value="title">{ui("标题顺序", "タイトル順")}</option>
            </select>
            <div className="asset-density" role="group" aria-label={ui("网格密度", "グリッド密度")}>
              <button type="button" aria-pressed={gridDensity === "comfortable"} onClick={() => setGridDensity("comfortable")}>{ui("大图", "大")}</button>
              <button type="button" aria-pressed={gridDensity === "compact"} onClick={() => setGridDensity("compact")}>{ui("紧凑", "コンパクト")}</button>
            </div>
          </div>
        </header>

        <div className="asset-summarybar">
          <div><span>{ui("照片总数", "写真総数")}</span><b>{draft.photos.length}</b></div>
          <p>{visiblePhotos.length} {ui("张结果", "件")} {selectedPhotoIds.length ? ui(` · 已选 ${selectedPhotoIds.length} 张`, ` · ${selectedPhotoIds.length}枚選択`) : ""}</p>
          <button type="button" onClick={toggleVisibleSelection} disabled={!visiblePhotos.length}>{allVisibleSelected ? ui("取消全选", "全選択を解除") : ui("全选结果", "結果をすべて選択")}</button>
        </div>

        <div className={`asset-workspace ${dragActive ? "is-dragging" : ""}`}>
          <section className="asset-browser">
            {dragActive && <div className="asset-drop-overlay"><UploadSimple size={30} weight="thin" /><strong>{ui("松开以导入照片", "ドロップして写真を読み込む")}</strong><span>{ui("照片会加入资料库，并可在任意章节中使用", "写真はライブラリに追加され、どの章でも使用できます")}</span></div>}
            <div className={`asset-grid is-${gridDensity}`}>
              {visiblePhotos.map((photo) => {
                const isSelected = selectedPhotoIds.includes(photo.id);
                return (
                  <article className={`asset-card ${photo.id === selected?.id ? "is-active" : ""} ${isSelected ? "is-selected" : ""}`} key={photo.id}>
                    <button className="asset-card__select" type="button" aria-pressed={isSelected} aria-label={`${isSelected ? ui("取消选择", "選択解除") : ui("选择", "選択")} ${ui("照片", "写真")} ${photo.id}`} onClick={() => togglePhotoSelection(photo.id)}>
                      {isSelected && <Check size={13} weight="bold" />}
                    </button>
                    <button className="asset-card__open" type="button" onClick={() => { setSelectedPhotoId(photo.id); setInspectorTab("content"); }} aria-label={`${ui("查看照片", "写真を表示")} ${photo.id}：${photo.zh || photo.ja || photo.en}`}>
                      <span className="asset-card__image"><img src={photo.thumbSrc || photo.src} alt="" /></span>
                    </button>
                    <div className="asset-card__meta">
                      <div className="asset-card__numbers">
                        <b>{ui("索引", "索引")} {photo.id}</b>
                        <em>{ui("公开", "公開")} {studioPublicNumberLabel(publicNumberMap.get(photo.id))}</em>
                        <time>{photo.date || "—"}</time>
                      </div>
                      <strong>{photo.zh || photo.ja || photo.en || ui(`照片 ${photo.id}`, `写真 ${photo.id}`)}</strong>
                    </div>
                  </article>
                );
              })}
            </div>
            {!visiblePhotos.length && <div className="asset-empty"><ImageSquare size={32} weight="thin" /><strong>{libraryQuery ? ui("没有匹配的照片", "一致する写真がありません") : ui("资料库还没有照片", "ライブラリに写真がありません")}</strong><span>{libraryQuery ? ui("尝试修改搜索关键词。", "検索語を変更してください。") : ui("可以拖入图片，或点击右上角导入照片。", "画像をドロップするか、右上から写真を読み込めます。")}</span></div>}
          </section>

          <aside className="asset-inspector">
            {selected ? (
              <>
                <header className="asset-inspector__preview">
                  <img src={selected.src} alt={selected.alt || selected.ja} />
                  <div className="asset-inspector__navigation">
                    <button type="button" onClick={() => selectAdjacentPhoto(-1)} disabled={visiblePhotos.length < 2} aria-label={ui("上一张照片", "前の写真")}><ArrowLeft size={15} /></button>
                    <div className="asset-inspector__numbering">
                      <span>{ui("索引", "索引")} {selected.id}</span>
                      <b>{ui("公开", "公開")} {studioPublicNumberLabel(selectedPublicNumber)}</b>
                      {selectedVisibleIndex >= 0 && <small>{selectedVisibleIndex + 1} / {visiblePhotos.length}</small>}
                    </div>
                    <button type="button" onClick={() => selectAdjacentPhoto(1)} disabled={visiblePhotos.length < 2} aria-label={ui("下一张照片", "次の写真")}><ArrowRight size={15} /></button>
                  </div>
                </header>

                <div className="asset-inspector__heading">
                  <div><span>SELECTED PHOTO</span><h2>{selected.zh || selected.ja || selected.en || ui(`照片 ${selected.id}`, `写真 ${selected.id}`)}</h2></div>
                  <div className="asset-inspector__heading-meta">
                    <div className="asset-inspector__number-badges" aria-label={ui("照片编号", "写真番号")}>
                      <span>{ui("索引", "索引")} <b>{selected.id}</b></span>
                      <span>{ui("公开", "公開")} <b>{studioPublicNumberLabel(selectedPublicNumber)}</b></span>
                    </div>
                  </div>
                </div>

                <div className="asset-inspector__tabs" role="tablist" aria-label={ui("照片详情", "写真詳細")}>
                  {[["content", ui("内容", "内容")], ["metadata", ui("信息", "情報")]].map(([id, label]) => <button type="button" role="tab" aria-selected={inspectorTab === id} onClick={() => setInspectorTab(id)} key={id}>{label}</button>)}
                </div>

                <div className="asset-inspector__body">
                  {inspectorTab === "content" && (
                    <section className="asset-inspector-panel">
                      <LanguageTabs value={editLanguage} onChange={setEditLanguage} />
                      <div className="asset-field-stack">
                        <Field label={languageField[3]} value={selected[languageField[0]] || ""} onChange={(value) => updatePhoto(languageField[0], value)} />
                        <Field label={languageField[4]} value={selected[languageField[1]] || ""} onChange={(value) => updatePhoto(languageField[1], value)} multiline hint={ui("可以留空；公开页面不会显示空描述。", "空欄にできます。公開ページでは空の説明は表示されません。")} />
                        <section className="asset-location-editor">
                          <div className="asset-location-editor__heading">
                            <span>PHOTO LOCATION</span>
                            <strong>{ui("灯箱地图位置", "ライトボックスの地図位置")}</strong>
                            <p>{ui("JPEG 中带有 GPS 时会自动读取，也可以手动填写。经纬度完整时，公开灯箱会显示地图。", "JPEGにGPSが含まれる場合は自動取得します。手入力も可能です。緯度・経度が揃うと公開ライトボックスに地図を表示します。")}</p>
                          </div>
                          <Field label={languageField[5]} value={selected[languageField[2]] || ""} onChange={(value) => updatePhoto(languageField[2], value)} hint={ui("例如：东京 · 浅草", "例：東京・浅草")} />
                          <div className="asset-location-editor__coordinates">
                            <Field label={ui("纬度", "緯度")} type="number" value={selected.latitude ?? ""} onChange={(value) => updatePhoto("latitude", value)} hint="-90 ～ 90" />
                            <Field label={ui("经度", "経度")} type="number" value={selected.longitude ?? ""} onChange={(value) => updatePhoto("longitude", value)} hint="-180 ～ 180" />
                          </div>
                        </section>
                        <Field label={ui("替代文字", "代替テキスト")} value={selected.alt || ""} onChange={(value) => updatePhoto("alt", value)} multiline hint={ui("用于无障碍阅读和图片无法加载时的说明。", "アクセシビリティと画像が表示できない場合の説明に使用します。")} />
                        <Field label={ui("标签", "タグ")} value={(selected.tags || []).join("，")} onChange={(value) => updatePhoto("tags", value.split(/[，,]/).map((tag) => tag.trim()).filter(Boolean))} hint={ui("使用逗号分隔，仅用于资料库搜索。", "カンマ区切り。ライブラリ検索にのみ使用します。")} />
                      </div>
                      <div className="asset-quick-chapter">
                        <div><span>CHAPTER ACTION</span><strong>{ui("加入任意作品集的章节", "任意の作品集の章へ追加")}</strong></div>
                        <label className="asset-target-select"><span>{ui("目标章节", "追加先の章")}</span><select value={targetChapterKey} onChange={(event) => setTargetChapterKey(event.target.value)} disabled={!chapterKeys.length}><option value="">{chapterKeys.length ? ui("选择章节", "章を選択") : ui("还没有可用章节", "利用可能な章がありません")}</option>{draft.collections.map((collection) => collection.exhibits.length ? <optgroup label={collection.titleJa.replace(/\n/g, " ")} key={collection.id}>{collection.exhibits.map((exhibit) => <option value={chapterKey(collection.id, exhibit.id)} key={exhibit.id}>{exhibit.ja} · {exhibit.works.length} {ui("张", "枚")}</option>)}</optgroup> : null)}</select></label>
                        <div className="asset-placement-actions">
                          <button type="button" onClick={() => placePhotoIds([selected.id])} disabled={!targetChapterKey}>{ui("加入章节", "章に追加")}</button>
                        </div>
                      </div>
                    </section>
                  )}


                  {inspectorTab === "metadata" && (
                    <section className="asset-inspector-panel asset-inspector-panel--metadata">
                      <div className="asset-readonly-notice">
                        <span>READ ONLY</span>
                        <div><strong>{ui("照片文件信息", "写真ファイル情報")}</strong><p>{ui("这些数据来自图片文件或导入时记录，只用于查看，不能在编辑器中修改。", "画像ファイルまたは読み込み時に記録された情報です。閲覧専用で、エディターからは変更できません。")}</p></div>
                      </div>

                      <div className="asset-metadata-refresh">
                        <div><strong>{ui("已有照片显示“未读取”？", "既存写真が「未取得」と表示されますか？")}</strong><p>{ui("旧版本导入时没有保存 EXIF。重新选择这张照片的原始 JPEG，即可补回参数，不会替换当前图片。", "旧バージョンではEXIFが保存されていません。元のJPEGを選び直すと、現在の画像を置き換えずに情報を補完できます。")}</p></div>
                        <label className={`studio-button studio-button--secondary ${metadataReading ? "is-disabled" : ""}`}>
                          {metadataReading ? ui("正在读取…", "読み取り中…") : ui("从原图读取信息", "元画像から情報を取得")}
                          <input type="file" accept="image/jpeg" hidden disabled={metadataReading} onChange={(event) => { const file = event.target.files?.[0]; if (file) refreshSelectedMetadata(file); event.target.value = ""; }} />
                        </label>
                      </div>

                      <div className="asset-metadata-grid">
                        <ReadOnlyMetadataItem label={ui("内部索引", "内部索引")} value={selected.id} />
                        <ReadOnlyMetadataItem label={ui("公开序号", "公開番号")} value={studioPublicNumberLabel(selectedPublicNumber)} />
                        <ReadOnlyMetadataItem label={ui("拍摄日期", "撮影日")} value={selected.date} />
                        <ReadOnlyMetadataItem label={ui("照片比例", "写真比率")} value={selected.shape === "landscape" ? ui("横幅", "横") : selected.shape === "square" ? ui("近方形", "正方形に近い") : selected.shape === "portrait" ? ui("竖幅", "縦") : selected.shape} />
                        <ReadOnlyMetadataItem label={ui("拍摄时间", "撮影日時")} value={selected.capturedAt} wide />
                        <ReadOnlyMetadataItem label={ui("相机记录", "カメラ記録")} value={selected.camera} wide />
                        <ReadOnlyMetadataItem label={ui("等效焦距", "35mm換算焦点距離")} value={selected.focal35} />
                        <ReadOnlyMetadataItem label={ui("实际焦距", "実焦点距離")} value={selected.focal} />
                        <ReadOnlyMetadataItem label={ui("光圈", "絞り")} value={selected.aperture} />
                        <ReadOnlyMetadataItem label={ui("快门", "シャッター")} value={selected.shutter} />
                        <ReadOnlyMetadataItem label="ISO" value={selected.iso} />
                        <ReadOnlyMetadataItem label={ui("原始尺寸", "元サイズ")} value={selected.dimensions} />
                        <ReadOnlyMetadataItem label={ui("GPS 纬度", "GPS 緯度")} value={selected.latitude} />
                        <ReadOnlyMetadataItem label={ui("GPS 经度", "GPS 経度")} value={selected.longitude} />
                      </div>

                      <section className="asset-delete-zone is-deletable">
                        <div><span>DELETE RECORD</span><strong>{ui("从编辑器删除照片记录", "エディターから写真記録を削除")}</strong><p>{ui("会从资料库、全部作品集和章节中移除，但磁盘中的原始照片文件不会删除。", "ライブラリ、すべての作品集と章から削除しますが、ディスク上の元画像は削除しません。")}</p></div>
                        <button type="button" onClick={deletePhoto}><Trash size={15} /> {ui("删除", "削除")}</button>
                      </section>
                    </section>
                  )}
                </div>
              </>
            ) : (
              <div className="asset-inspector-empty"><ImageSquare size={30} weight="thin" /><strong>{ui("选择一张照片", "写真を選択")}</strong><span>{ui("标题、描述和拍摄信息会显示在这里。", "タイトル、説明、撮影情報がここに表示されます。")}</span></div>
            )}
          </aside>
        </div>

        {selectedPhotoIds.length > 0 && (
          <div className="asset-batch-dock" role="region" aria-label={ui("批量处理照片", "写真を一括処理")}>
            <div className="asset-batch-dock__count"><strong>{selectedPhotoIds.length}</strong><span>{ui("张已选", "枚選択")}</span></div>
            <label><span>{ui("目标章节", "追加先の章")}</span><select value={targetChapterKey} onChange={(event) => setTargetChapterKey(event.target.value)} disabled={!chapterKeys.length}><option value="">{ui("选择章节", "章を選択")}</option>{draft.collections.map((collection) => collection.exhibits.length ? <optgroup label={collection.titleJa.replace(/\n/g, " ")} key={collection.id}>{collection.exhibits.map((exhibit) => <option value={chapterKey(collection.id, exhibit.id)} key={exhibit.id}>{exhibit.ja} · {exhibit.works.length} {ui("张", "枚")}</option>)}</optgroup> : null)}</select></label>
            <button type="button" onClick={() => { placePhotoIds(selectedPhotoIds); setSelectedPhotoIds([]); }} disabled={!targetChapterKey}>{ui("加入章节", "章に追加")}</button>
            <button className="is-danger" type="button" onClick={() => deletePhotoIds(selectedPhotoIds)}><Trash size={14} /> {ui("批量删除", "一括削除")}</button>
            <button className="asset-batch-dock__clear" type="button" onClick={() => setSelectedPhotoIds([])} aria-label={ui("取消选择", "選択解除")}><X size={16} /></button>
          </div>
        )}
      </section>
    </div>
  );
}

function ChapterPanel({ draft, selectedCollectionId, selectedExhibitId, setSelectedExhibitId, setSelectedPhotoId, setView, mutate }) {
  const { language: uiLanguage, ui } = useStudioUi();
  const [language, setLanguage] = useState("zh");
  const [availableQuery, setAvailableQuery] = useState("");
  const [showUnusedOnly, setShowUnusedOnly] = useState(true);
  const [dragPhotoIndex, setDragPhotoIndex] = useState(null);
  const [selectedRelatedPhotoIds, setSelectedRelatedPhotoIds] = useState([]);
  const [relatedGroupLayout, setRelatedGroupLayout] = useState("auto");
  const [relatedEditorOpen, setRelatedEditorOpen] = useState(false);
  const collection = draft.collections.find((item) => item.id === selectedCollectionId) || draft.collections[0];
  const exhibit = collection.exhibits.find((item) => item.id === selectedExhibitId) || collection.exhibits[0];

  useEffect(() => {
    if (!collection.exhibits.length) return;
    if (!collection.exhibits.some((item) => item.id === selectedExhibitId)) setSelectedExhibitId(collection.exhibits[0].id);
  }, [collection.id, collection.exhibits, selectedExhibitId, setSelectedExhibitId]);

  useEffect(() => {
    setSelectedRelatedPhotoIds([]);
    setRelatedGroupLayout("auto");
    setRelatedEditorOpen(false);
  }, [collection.id, exhibit?.id]);

  if (!exhibit) return <div className="studio-panel-content"><PanelHeading eyebrow="CHAPTER" title={ui("还没有章节", "章がありません")} description={ui("在当前分类中建立第一章，再开始编排照片。", "現在の作品集に最初の章を作成してから、写真の配置を始めてください。")} /><div className="studio-empty"><Layout size={34} weight="thin" /><p>{ui("当前分类没有章节。", "現在の作品集には章がありません。")}</p></div></div>;

  const exhibitIndex = collection.exhibits.findIndex((item) => item.id === exhibit.id);
  const updateExhibit = (key, value) => mutate((next) => {
    const target = next.collections.find((item) => item.id === collection.id).exhibits.find((item) => item.id === exhibit.id);
    target[key] = value;
  });
  const languageFields = {
    ja: { title: "ja", note: "noteJa" },
    zh: { title: "zh", note: "noteZh" },
    en: { title: "en", note: "noteEn" },
  }[language];

  const publicNumberMap = useMemo(() => studioPublicNumberMap(draft), [draft.collections, draft.photos]);
  const availableUsageMap = useMemo(() => {
    const usageMap = new Map();
    const addUsage = (photoId, label) => {
      if (!photoId) return;
      const current = usageMap.get(photoId) || { count: 0, locations: [] };
      current.count += 1;
      current.locations.push(label);
      usageMap.set(photoId, current);
    };

    for (const item of draft.collections || []) {
      const collectionTitle = item.titleZh || item.titleJa || item.titleEn || item.id;
      if (item.coverPhotoId) addUsage(item.coverPhotoId, `${collectionTitle} / ${ui("封面", "カバー")}`);
      for (const chapter of item.exhibits || []) {
        if (item.id === collection.id && chapter.id === exhibit.id) continue;
        const chapterTitle = chapter.zh || chapter.ja || chapter.en || chapter.id;
        for (const photoId of new Set(chapter.works || [])) addUsage(photoId, `${collectionTitle} / ${chapterTitle}`);
      }
    }
    return usageMap;
  }, [draft.collections, collection.id, exhibit.id, uiLanguage]);

  const moveExhibit = (direction) => mutate((next) => {
    const list = next.collections.find((item) => item.id === collection.id).exhibits;
    const from = list.findIndex((item) => item.id === exhibit.id);
    const to = from + direction;
    if (to < 0 || to >= list.length) return;
    [list[from], list[to]] = [list[to], list[from]];
  });

  const addExhibit = () => {
    const id = `chapter-${Date.now()}`;
    mutate((next) => {
      const target = next.collections.find((item) => item.id === collection.id);
      target.exhibits.splice(exhibitIndex + 1, 0, { id, type: "auto", ja: "新しい章", zh: "新的章节", en: "NEW CHAPTER", works: [], mark: "square", noteJa: "", noteZh: "", noteEn: "" });
    });
    setSelectedExhibitId(id);
  };

  const removeExhibit = () => {
    if (!window.confirm(ui(`删除章节“${exhibit.ja}”？照片仍会保留在全局资料库，可继续用于其他章节。`, `章「${exhibit.ja}」を削除しますか？ 写真は共通ライブラリに残り、ほかの章でも引き続き使用できます。`))) return;
    const fallback = collection.exhibits[exhibitIndex + 1] || collection.exhibits[exhibitIndex - 1];
    mutate((next) => {
      const target = next.collections.find((item) => item.id === collection.id);
      target.exhibits = target.exhibits.filter((item) => item.id !== exhibit.id);
    });
    setSelectedExhibitId(fallback?.id || "");
  };

  const movePhoto = (from, to) => {
    if (to < 0 || to >= exhibit.works.length || from === to) return;
    const nextWorks = [...exhibit.works];
    const [moved] = nextWorks.splice(from, 1);
    nextWorks.splice(to, 0, moved);
    mutate((next) => {
      const target = next.collections.find((item) => item.id === collection.id).exhibits.find((item) => item.id === exhibit.id);
      target.works = nextWorks;
      for (const group of target.photoGroups || []) {
        group.photoIds.sort((left, right) => nextWorks.indexOf(left) - nextWorks.indexOf(right));
      }
    });
  };

  const availablePhotos = draft.photos
    .filter((photo) => !exhibit.works.includes(photo.id))
    .filter((photo) => !showUnusedOnly || !availableUsageMap.has(photo.id))
    .filter((photo) => {
      const query = availableQuery.trim().toLocaleLowerCase();
      return !query || [photo.id, photo.ja, photo.zh, photo.en, ...(photo.tags || [])].some((value) => String(value || "").toLocaleLowerCase().includes(query));
    });

  const addPhotoToChapter = (photoId) => mutate((next) => {
    const targetCollection = next.collections.find((item) => item.id === collection.id);
    const targetExhibit = targetCollection.exhibits.find((item) => item.id === exhibit.id);
    targetExhibit.works = [...new Set([...targetExhibit.works, photoId])];
  });

  const openPhotoEditor = (photoId) => {
    setSelectedPhotoId(photoId);
    setView("photos");
  };

  const removePhotoFromChapter = (photoIndex) => {
    const removedPhotoId = exhibit.works[photoIndex];
    mutate((next) => {
      const target = next.collections.find((item) => item.id === collection.id).exhibits.find((item) => item.id === exhibit.id);
      target.works = target.works.filter((_, itemIndex) => itemIndex !== photoIndex);
    });
    setSelectedRelatedPhotoIds((current) => current.filter((photoId) => photoId !== removedPhotoId));
  };

  const relatedGroups = Array.isArray(exhibit.photoGroups) ? exhibit.photoGroups : [];
  const relatedPhotoGroupMap = new Map();
  relatedGroups.forEach((group, groupIndex) => {
    for (const photoId of group.photoIds || []) relatedPhotoGroupMap.set(photoId, groupIndex);
  });

  const toggleRelatedPhoto = (photoId) => {
    if (relatedPhotoGroupMap.has(photoId)) return;
    if (!selectedRelatedPhotoIds.includes(photoId)) setRelatedEditorOpen(true);
    setSelectedRelatedPhotoIds((current) => {
      if (current.includes(photoId)) return current.filter((item) => item !== photoId);
      if (current.length >= 6) {
        window.alert(ui("每个关联组最多包含 6 张照片。", "1つの関連セットには最大6枚まで追加できます。"));
        return current;
      }
      return [...current, photoId];
    });
  };

  const createRelatedGroup = () => {
    const orderedPhotoIds = exhibit.works.filter((photoId) => selectedRelatedPhotoIds.includes(photoId) && !relatedPhotoGroupMap.has(photoId));
    if (orderedPhotoIds.length < 2 || orderedPhotoIds.length > 6) return;
    mutate((next) => {
      const target = next.collections.find((item) => item.id === collection.id).exhibits.find((item) => item.id === exhibit.id);
      const groups = Array.isArray(target.photoGroups) ? target.photoGroups : [];
      target.photoGroups = [...groups, {
        id: `related-${Date.now()}`,
        layout: relatedGroupLayout,
        photoIds: orderedPhotoIds,
      }];
    });
    setSelectedRelatedPhotoIds([]);
  };

  const updateRelatedGroupLayout = (groupId, layout) => mutate((next) => {
    const target = next.collections.find((item) => item.id === collection.id).exhibits.find((item) => item.id === exhibit.id);
    const group = (target.photoGroups || []).find((item) => item.id === groupId);
    if (group) group.layout = layout;
  });

  const removeRelatedGroup = (groupId) => mutate((next) => {
    const target = next.collections.find((item) => item.id === collection.id).exhibits.find((item) => item.id === exhibit.id);
    const remaining = (target.photoGroups || []).filter((item) => item.id !== groupId);
    if (remaining.length) target.photoGroups = remaining;
    else delete target.photoGroups;
  });

  const relatedLayoutPresetsForUi = relatedLayoutPresets[uiLanguage];
  const relatedLayoutOptions = relatedLayoutPresetsForUi.map(({ id, label }) => [id, label]);


  return (
    <div className="studio-panel-content studio-panel-content--chapter">
      <PanelHeading eyebrow={`CHAPTER ${String(exhibitIndex + 1).padStart(2, "0")}`} title={exhibit.ja} description={`${collection.titleJa.replace(/\n/g, " ")} · ${exhibit.works.length} ${ui("张照片", "枚の写真")}`} />


      <div className="studio-chapter-switcher">
        {collection.exhibits.map((item, index) => <button className={item.id === exhibit.id ? "is-active" : ""} type="button" onClick={() => setSelectedExhibitId(item.id)} key={item.id}><span>{String(index + 1).padStart(2, "0")}</span><b>{item.ja}</b><small>{item.works.length}</small></button>)}
        <button className="is-add" type="button" onClick={addExhibit}><Plus size={15} /> {ui("新建", "追加")}</button>
      </div>

      <div className="studio-page-grid studio-page-grid--chapter">
        <StudioCard eyebrow="STRUCTURE" title={ui("章节设置", "章の設定")} description={ui("编排策略与章节顺序。", "レイアウト方法と章の順序を設定します。")}>
          <div className="studio-form-grid studio-form-grid--single">
            <SelectField label={ui("编排方式", "レイアウト方式")} value={getStudioExhibitType(exhibit.type)} onChange={(value) => updateExhibit("type", value)}>{exhibitTypes[uiLanguage].map(([value, label]) => <option value={value} key={value}>{label}</option>)}</SelectField>
            <p className="studio-field-note">{exhibitTypeDescriptions[uiLanguage][getStudioExhibitType(exhibit.type)]}</p>
          </div>
          <div className="studio-inline-buttons"><button type="button" onClick={() => moveExhibit(-1)} disabled={exhibitIndex === 0}><ArrowUp size={14} /> {ui("上移章节", "章を上へ")}</button><button type="button" onClick={() => moveExhibit(1)} disabled={exhibitIndex === collection.exhibits.length - 1}><ArrowDown size={14} /> {ui("下移章节", "章を下へ")}</button><button className="is-danger" type="button" onClick={removeExhibit}><Trash size={14} /> {ui("删除", "削除")}</button></div>
        </StudioCard>

        <StudioCard eyebrow="COPY" title={ui("章节文字", "章のテキスト")} description={ui("一次编辑一种语言。", "一度に1つの言語を編集します。")} className="studio-card--wide">
          <LanguageTabs value={language} onChange={setLanguage} />
          <div className="studio-form-grid studio-form-grid--single studio-form-grid--comfortable">
            <Field label={ui("章节标题", "章タイトル")} value={exhibit[languageFields.title] || ""} onChange={(value) => updateExhibit(languageFields.title, value)} />
            <Field label={ui("补充说明", "補足説明")} value={exhibit[languageFields.note] || ""} onChange={(value) => updateExhibit(languageFields.note, value)} />
          </div>
        </StudioCard>
      </div>

      <StudioCard eyebrow="SEQUENCE" title={ui("当前照片顺序", "現在の写真順序")} description={ui("拖动卡片，或用左右按钮调整顺序。", "カードをドラッグするか、左右ボタンで順序を調整します。")} className="studio-card--full">
        <div className="studio-sequence-list">
          {exhibit.works.map((photoId, index) => {
            const photo = draft.photos.find((item) => item.id === photoId);
            return (
              <article
                className={`${selectedRelatedPhotoIds.includes(photoId) ? "is-related-selected" : ""}${relatedPhotoGroupMap.has(photoId) ? " is-related-grouped" : ""}`.trim()}
                draggable
                onDragStart={(event) => {
                  if (event.target.closest(".studio-sequence-group-toggle")) {
                    event.preventDefault();
                    return;
                  }
                  setDragPhotoIndex(index);
                }}
                onDragOver={(event) => event.preventDefault()}
                onDrop={() => { movePhoto(dragPhotoIndex, index); setDragPhotoIndex(null); }}
                key={`${photoId}-${index}`}
              >
                {relatedPhotoGroupMap.has(photoId) ? (
                  <span className="studio-sequence-group-state">{ui("组", "組")} {String(relatedPhotoGroupMap.get(photoId) + 1).padStart(2, "0")}</span>
                ) : (
                  <button
                    className="studio-sequence-group-toggle"
                    type="button"
                    aria-pressed={selectedRelatedPhotoIds.includes(photoId)}
                    onClick={() => toggleRelatedPhoto(photoId)}
                    title={selectedRelatedPhotoIds.includes(photoId) ? ui("取消关联组选择", "関連セットの選択を解除") : ui("选入关联影像组", "関連写真セットに選択")}
                  >
                    {selectedRelatedPhotoIds.includes(photoId) && <Check size={11} weight="bold" />}
                    <span>{selectedRelatedPhotoIds.includes(photoId) ? ui("已选", "選択中") : ui("选择", "選択")}</span>
                  </button>
                )}
                <button
                  className="studio-sequence-open"
                  type="button"
                  onClick={() => openPhotoEditor(photoId)}
                  aria-label={`${ui("编辑照片", "写真を編集")} ${photoId}：${photo?.zh || photo?.ja || photo?.en || ui("未命名", "無題")}`}
                  title={ui("打开照片信息编辑", "写真情報を編集")}
                >
                  <img src={photo?.thumbSrc || photo?.src} alt="" draggable="false" />
                  <span className="studio-sequence-copy">
                    <span className="studio-sequence-position">{ui("章内", "章内")} {String(index + 1).padStart(2, "0")}</span>
                    <b>{photo?.zh || photo?.ja || photo?.en || photoId}</b>
                    <small><span>{ui("索引", "索引")} {photoId}</span><em>{ui("公开", "公開")} {studioPublicNumberLabel(publicNumberMap.get(photoId))}</em></small>
                  </span>
                </button>
                <div className="studio-sequence-actions">
                  <button type="button" onClick={() => movePhoto(index, index - 1)} disabled={index === 0} aria-label={ui("向左移动", "左へ移動")}><ArrowLeft size={14} /></button>
                  <button type="button" onClick={() => movePhoto(index, index + 1)} disabled={index === exhibit.works.length - 1} aria-label={ui("向右移动", "右へ移動")}><ArrowRight size={14} /></button>
                  <button className="is-remove" type="button" onClick={() => removePhotoFromChapter(index)} aria-label={`${ui("从当前章节移除照片", "現在の章から写真を外す")} ${photoId}`} title={ui("从当前章节移除", "現在の章から外す")}><Trash size={14} /></button>
                </div>
              </article>
            );
          })}
          {!exhibit.works.length && <div className="studio-empty-inline"><ImageSquare size={25} weight="thin" /><span>{ui("这一章还没有照片，从下方资料中添加。", "この章にはまだ写真がありません。下のライブラリから追加してください。")}</span></div>}
        </div>

        <section className="studio-related-editor" aria-label={ui("关联影像组编辑", "関連写真セット編集")}>
          <header className="studio-related-editor__heading">
            <div>
              <span>RELATED SETS</span>
              <h3>{ui("关联影像组", "関連写真セット")}</h3>
              <p>{ui("在上方选择 2–6 张尚未分组的照片，再建立一个整体编排。每张照片只能属于一个关联组。", "上で未グループの写真を2〜6枚選び、ひとつのまとまりとして配置します。各写真は1つのセットにのみ所属できます。")}</p>
            </div>
            <div className="studio-related-editor__heading-actions">
              <strong>{relatedGroups.length} {ui("组", "組")}{selectedRelatedPhotoIds.length > 0 ? ` · ${selectedRelatedPhotoIds.length} ${ui("张已选", "枚選択")}` : ""}</strong>
              <button
                className="studio-related-editor__toggle"
                type="button"
                aria-expanded={relatedEditorOpen}
                onClick={() => setRelatedEditorOpen((current) => !current)}
              >
                <span>{relatedEditorOpen ? ui("收起预设", "プリセットを閉じる") : ui("选择版式", "レイアウトを選択")}</span>
                <CaretDown size={13} />
              </button>
            </div>
          </header>

          <div className={`studio-related-editor__collapse${relatedEditorOpen ? " is-open" : ""}`}>
            <div className="studio-related-editor__collapse-inner">
              <div className="studio-related-editor__create">
                <div className="studio-related-editor__create-head">
                  <div className="studio-related-editor__selection">
                    <b>{selectedRelatedPhotoIds.length}</b>
                    <span>{ui("张已选择", "枚選択中")}</span>
                    {selectedRelatedPhotoIds.length > 0 && <button type="button" onClick={() => setSelectedRelatedPhotoIds([])}>{ui("清除", "クリア")}</button>}
                  </div>
                  <button className="studio-related-editor__create-button" type="button" onClick={createRelatedGroup} disabled={selectedRelatedPhotoIds.length < 2 || selectedRelatedPhotoIds.length > 6}>
                    <Plus size={14} /> {ui("建立关联组", "関連セットを作成")}
                  </button>
                </div>
                <div className="studio-related-preset-picker" role="radiogroup" aria-label={ui("组内版式", "セット内レイアウト")}>
                  {relatedLayoutPresetsForUi.map((preset) => (
                    <button
                      className={relatedGroupLayout === preset.id ? "is-active" : ""}
                      type="button"
                      role="radio"
                      aria-checked={relatedGroupLayout === preset.id}
                      onClick={() => setRelatedGroupLayout(preset.id)}
                      key={preset.id}
                    >
                      <RelatedLayoutPreview layout={preset.id} />
                      <span><b>{preset.label}</b><small>{preset.hint}</small></span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {relatedGroups.length > 0 ? (
            <div className="studio-related-groups">
              {relatedGroups.map((group, groupIndex) => (
                <article className="studio-related-group-card" key={group.id}>
                  <div className="studio-related-group-card__number"><span>{ui("组", "組")}</span><b>{String(groupIndex + 1).padStart(2, "0")}</b></div>
                  <div className="studio-related-group-card__photos">
                    {(group.photoIds || []).map((photoId) => {
                      const photo = draft.photos.find((item) => item.id === photoId);
                      return <img src={photo?.thumbSrc || photo?.src} alt="" title={photo?.zh || photo?.ja || photoId} key={photoId} />;
                    })}
                  </div>
                  <div className="studio-related-group-card__layout">
                    <RelatedLayoutPreview layout={group.layout || "auto"} />
                    <label>
                      <span>{ui("版式", "レイアウト")}</span>
                      <select value={group.layout || "auto"} onChange={(event) => updateRelatedGroupLayout(group.id, event.target.value)}>
                        {relatedLayoutOptions.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
                      </select>
                    </label>
                  </div>
                  <button className="studio-related-group-card__remove" type="button" onClick={() => removeRelatedGroup(group.id)}><X size={13} /> {ui("解除分组", "セット解除")}</button>
                </article>
              ))}
            </div>
          ) : (
            <div className="studio-related-editor__empty">{ui("当前章节还没有关联影像组。", "現在の章には関連写真セットがありません。")}</div>
          )}
        </section>
      </StudioCard>

      <StudioCard eyebrow="AVAILABLE" title={ui("全局照片资料库", "共通写真ライブラリ")} description={ui("每个章节都访问同一份照片资料库；照片无需归属任何分类即可直接加入。", "すべての章は同じ写真ライブラリを参照します。写真は特定の作品集に属していなくても追加できます。")} className="studio-card--full">
        <div className="studio-available-toolbar">
          <label className="photo-library-search studio-available-search"><MagnifyingGlass size={15} /><input value={availableQuery} onChange={(event) => setAvailableQuery(event.target.value)} placeholder={ui("搜索编号、标题或标签", "番号・タイトル・タグを検索")} /></label>
          <label className="studio-filter-switch">
            <input type="checkbox" checked={showUnusedOnly} onChange={(event) => setShowUnusedOnly(event.target.checked)} />
            <span className="studio-filter-switch__track" aria-hidden="true"><i /></span>
            <span className="studio-filter-switch__copy"><b>{ui("仅显示未使用", "未使用のみ表示")}</b><small>{showUnusedOnly ? ui("已开启", "オン") : ui("已关闭", "オフ")}</small></span>
          </label>
        </div>
        <div className="studio-available-grid">
          {availablePhotos.map((photo) => {
            const usage = availableUsageMap.get(photo.id);
            const usageTitle = usage?.locations.join("\n") || "";
            return (
              <button type="button" onClick={() => addPhotoToChapter(photo.id)} key={photo.id}>
                <div className="studio-available-thumb">
                  <img src={photo.thumbSrc || photo.src} alt="" />
                  {usage && <span className="studio-available-usage" title={usageTitle} aria-label={ui(`已在其他位置使用，共 ${usage.count} 处`, `ほかの場所で使用中、合計 ${usage.count}か所`)}>{ui("已使用", "使用中")}</span>}
                </div>
                <span className="studio-available-copy"><b>{ui("索引", "索引")} {photo.id} · {ui("公开", "公開")} {studioPublicNumberLabel(publicNumberMap.get(photo.id))}</b><small>{photo.zh || photo.ja || photo.en}</small></span>
                <Plus size={15} />
              </button>
            );
          })}
          {!availablePhotos.length && <div className="studio-empty-inline"><Check size={22} /><span>{availableQuery ? ui("没有匹配照片", "一致する写真がありません") : showUnusedOnly ? ui("没有未使用的可用照片", "未使用の写真がありません") : ui("资料库中的照片都已加入本章", "ライブラリの写真はすべてこの章に追加済みです")}</span></div>}
        </div>
      </StudioCard>
    </div>
  );
}

function LoadingScreen({ error, onRetry, ui }) {
  return (
    <main className="studio-loading">
      <span>HAKUNE STUDIO</span>
      {error
        ? <><h1>{ui("无法读取内容", "コンテンツを読み込めません")}</h1><p>{error}</p><button type="button" onClick={onRetry}><ArrowClockwise size={17} /> {ui("重试", "再試行")}</button></>
        : <><div className="studio-loading__line" /><p>{ui("正在整理摄影档案…", "写真アーカイブを準備しています…")}</p></>}
    </main>
  );
}

export function Studio() {
  const [uiLanguage, setUiLanguage] = useState(() => {
    try {
      return window.localStorage.getItem("hakune-studio-ui-language") === "ja" ? "ja" : "zh";
    } catch {
      return "zh";
    }
  });
  const [uiTheme, setUiTheme] = useState(() => {
    try {
      return normalizeThemeMode(window.localStorage.getItem("hakune-studio-theme-mode-v1"), "light");
    } catch {
      return "light";
    }
  });
  const ui = (zh, ja) => uiLanguage === "ja" ? ja : zh;
  const uiContextValue = useMemo(() => ({ language: uiLanguage, ui }), [uiLanguage]);
  const [draft, setDraft] = useState(null);
  const [error, setError] = useState("");
  const [view, setView] = useState("site");
  const [selectedPhotoId, setSelectedPhotoId] = useState("");
  const [selectedCollectionId, setSelectedCollectionId] = useState("");
  const [selectedExhibitId, setSelectedExhibitId] = useState("");
  const [saveState, setSaveState] = useState("saved");
  const [previewRevision, setPreviewRevision] = useState(() => Date.now());
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewExpanded, setPreviewExpanded] = useState(false);
  const [previewDevice, setPreviewDevice] = useState("desktop");
  const [previewScale, setPreviewScale] = useState(0.5);
  const previewRef = useRef(null);
  const previewCanvasRef = useRef(null);
  const editorRef = useRef(null);
  const historyRef = useRef({ past: [], future: [] });
  const draftRevisionRef = useRef(0);
  const savingRef = useRef(false);

  const load = async () => {
    setError("");
    try {
      const response = await fetch("/__studio/content");
      if (!response.ok) throw new Error(ui("请确认 Studio 是通过 npm run studio 启动的。", "Studio が npm run studio で起動されているか確認してください。"));
      const content = normalizeContent(await response.json());
      const collectionId = content.site.defaultCollectionId || content.collections[0]?.id || "";
      setDraft(content);
      setSelectedPhotoId(content.photos[0]?.id || "");
      setSelectedCollectionId(collectionId);
      setSelectedExhibitId(content.collections.find((item) => item.id === collectionId)?.exhibits[0]?.id || "");
      setPreviewRevision(Date.now());
      setSaveState("saved");
      historyRef.current = { past: [], future: [] };
      draftRevisionRef.current = 0;
    } catch (loadError) {
      setError(loadError.message);
    }
  };

  useEffect(() => { load(); }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem("hakune-studio-ui-language", uiLanguage);
    } catch {
      // Storage can be unavailable in private browsing; the current session still works.
    }
    document.documentElement.lang = uiLanguage === "ja" ? "ja" : "zh-CN";
  }, [uiLanguage]);

  useEffect(() => {
    const mode = normalizeThemeMode(uiTheme, "light");
    try {
      window.localStorage.setItem("hakune-studio-theme-mode-v1", mode);
    } catch {
      // Storage can be unavailable in private browsing; the current session still works.
    }
    document.documentElement.dataset.studioThemeMode = mode;
    document.documentElement.style.colorScheme = mode;
    return () => {
      delete document.documentElement.dataset.studioThemeMode;
      document.documentElement.style.colorScheme = "";
    };
  }, [uiTheme]);

  useEffect(() => {
    if (!draft) {
      document.title = "HAKUNE STUDIO — 编辑器";
      setDocumentFavicon("");
      return;
    }
    const customTitle = String(draft.site.browserTitle || "").trim();
    const archiveName = String(draft.site.archiveName || "HAKUNE ARCHIVE").trim();
    const publicTitle = customTitle || `${archiveName} — 写真作品集`;
    document.title = `${publicTitle} — 编辑器`;
    setDocumentFavicon(draft.site.faviconSrc);
  }, [draft?.site?.archiveName, draft?.site?.browserTitle, draft?.site?.faviconSrc]);

  const activeCollection = useMemo(() => draft?.collections.find((item) => item.id === selectedCollectionId) || draft?.collections[0], [draft, selectedCollectionId]);
  const activeExhibit = useMemo(() => activeCollection?.exhibits.find((item) => item.id === selectedExhibitId) || activeCollection?.exhibits[0], [activeCollection, selectedExhibitId]);

  useEffect(() => {
    if (!activeCollection) return;
    if (!activeCollection.exhibits.some((item) => item.id === selectedExhibitId)) setSelectedExhibitId(activeCollection.exhibits[0]?.id || "");
  }, [activeCollection?.id, activeCollection?.exhibits, selectedExhibitId]);

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return undefined;
    const frame = window.requestAnimationFrame(() => {
      editor.scrollTo({ top: 0, behavior: "smooth" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [view, selectedCollectionId, selectedExhibitId]);

  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas || !previewOpen || !("ResizeObserver" in window)) return undefined;
    const updateScale = () => {
      const device = previewDevices[previewDevice];
      const availableWidth = Math.max(280, canvas.clientWidth - 32);
      const availableHeight = Math.max(420, canvas.clientHeight - 32);
      const maxScale = previewDevice === "mobile" ? 1 : 0.78;
      setPreviewScale(Math.max(0.3, Math.min(maxScale, availableWidth / device.width, availableHeight / device.height)));
    };
    const observer = new ResizeObserver(updateScale);
    observer.observe(canvas);
    updateScale();
    return () => observer.disconnect();
  }, [previewOpen, previewExpanded, previewDevice]);

  const previewFocusPhotoId = view === "photos" ? selectedPhotoId : view === "chapter" ? activeExhibit?.works[0] || null : null;
  const previewFocusCategoryId = ["collection", "chapter"].includes(view) ? activeCollection?.id : null;
  const previewCollectionId = ["collection", "chapter"].includes(view) ? activeCollection?.id : null;

  useEffect(() => {
    if (!draft || !previewOpen || !previewRef.current?.contentWindow) return;
    previewRef.current.contentWindow.postMessage({ type: "hakune-preview", content: draft, focusPhotoId: previewFocusPhotoId, focusCategoryId: previewFocusCategoryId, previewCollectionId }, window.location.origin);
  }, [draft, previewOpen, view, selectedPhotoId, selectedCollectionId, selectedExhibitId]);

  const mutate = (recipe) => {
    setDraft((current) => {
      const next = clone(current);
      recipe(next);
      normalizeContent(next);
      historyRef.current.past.push(current);
      if (historyRef.current.past.length > 60) historyRef.current.past.shift();
      historyRef.current.future = [];
      draftRevisionRef.current += 1;
      return next;
    });
    setSaveState("dirty");
  };

  const undo = () => {
    const previous = historyRef.current.past.pop();
    if (!previous) return;
    setDraft((current) => {
      historyRef.current.future.push(current);
      draftRevisionRef.current += 1;
      return previous;
    });
    setSaveState("dirty");
  };

  const redo = () => {
    const next = historyRef.current.future.pop();
    if (!next) return;
    setDraft((current) => {
      historyRef.current.past.push(current);
      draftRevisionRef.current += 1;
      return next;
    });
    setSaveState("dirty");
  };

  const save = async () => {
    if (!draft || savingRef.current) return;

    const saveRevision = draftRevisionRef.current;
    const contentToSave = normalizeContent(clone(draft));
    savingRef.current = true;
    setSaveState("saving");

    try {
      const response = await fetch("/__studio/content", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(contentToSave),
      });
      if (!response.ok) throw new Error(await response.text());

      const hasNewerChanges = draftRevisionRef.current !== saveRevision;
      setSaveState(hasNewerChanges ? "dirty" : "saved");
      setPreviewRevision(Date.now());

      if (!hasNewerChanges) {
        historyRef.current = { past: [], future: [] };
        setDraft(contentToSave);
      }

      if ("BroadcastChannel" in window) {
        const channel = new BroadcastChannel("hakune-studio-content");
        channel.postMessage({ type: "saved", content: contentToSave });
        channel.close();
      }
    } catch (saveError) {
      setSaveState("error");
      window.alert(ui(`保存失败：${saveError.message}`, `保存に失敗しました：${saveError.message}`));
    } finally {
      savingRef.current = false;
    }
  };

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      if (event.key.toLowerCase() === "s") { event.preventDefault(); save(); }
      if (event.key.toLowerCase() === "z" && !event.shiftKey) { event.preventDefault(); undo(); }
      if ((event.key.toLowerCase() === "z" && event.shiftKey) || event.key.toLowerCase() === "y") { event.preventDefault(); redo(); }
    };
    const handleBeforeUnload = (event) => { if (saveState === "dirty" || saveState === "error") { event.preventDefault(); event.returnValue = ""; } };
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => { window.removeEventListener("keydown", handleKeyDown); window.removeEventListener("beforeunload", handleBeforeUnload); };
  }, [draft, saveState]);

  const addCollection = () => {
    const id = `collection-${Date.now()}`;
    mutate((next) => { next.collections.push({ id, status: "draft", coverPhotoId: next.photos[0]?.id || "", eyebrow: "PHOTO COLLECTION", titleJa: "新しい分類", titleZh: "新的分类", titleEn: "NEW COLLECTION", statusLabelJa: "継続更新", statusLabelZh: "持续更新", statusLabelEn: "ONGOING ARCHIVE", focus: "", introJa: "この分類に収めた写真の記録。", introZh: "收录在这个分类中的影像记录。", density: "standard", photoIds: [], exhibits: [] }); });
    setSelectedCollectionId(id);
    setSelectedExhibitId("");
    setView("collection");
  };

  const selectCollection = (collectionId, nextView = "collection") => {
    const collection = draft.collections.find((item) => item.id === collectionId);
    setSelectedCollectionId(collectionId);
    setSelectedExhibitId(collection?.exhibits[0]?.id || "");
    setView(nextView);
  };

  if (!draft) {
    return (
      <StudioUiContext.Provider value={uiContextValue}>
        <LoadingScreen error={error} onRetry={load} ui={ui} />
      </StudioUiContext.Provider>
    );
  }

  const viewLabels = uiLanguage === "ja"
    ? { site: "サイト設定", collection: "作品集設定", chapter: "章の編集", photos: "写真ライブラリ", social: "リアクション管理" }
    : { site: "网站设置", collection: "分类设置", chapter: "章节编排", photos: "照片资料库", social: "互动管理" };
  const studioViewKey = view === "collection"
    ? `${view}-${activeCollection.id}`
    : view === "chapter"
      ? `${view}-${activeExhibit?.id || "empty"}`
      : view;

  return (
    <StudioUiContext.Provider value={uiContextValue}>
    <div className="studio-shell" data-ui-language={uiLanguage} data-theme={uiTheme}>
      <aside className="studio-sidebar">
        <div className="studio-brand"><span>HAKUNE</span><small>CONTENT STUDIO</small></div>
        <nav className="studio-primary-nav" aria-label={ui("Studio 功能", "Studio 機能")}>
          {primaryViews.map((item) => { const Icon = item.icon; return <button className={view === item.id ? "is-active" : ""} type="button" onClick={() => setView(item.id)} key={item.id}><Icon size={18} weight="thin" /><span>{uiLanguage === "ja" ? item.labelJa : item.labelZh}</span></button>; })}
        </nav>

        <div className="studio-tree-heading"><span>COLLECTIONS</span><button type="button" onClick={addCollection} aria-label={ui("新建分类", "作品集を追加")}><Plus size={15} /></button></div>
        <div className="studio-collection-tree">
          {draft.collections.map((collection) => {
            const isActive = collection.id === activeCollection.id;
            const cover = draft.photos.find((photo) => photo.id === collection.coverPhotoId) || draft.photos[0];
            return (
              <section className={isActive ? "is-active" : ""} key={collection.id}>
                <button className="studio-tree-collection" type="button" onClick={() => selectCollection(collection.id)}>
                  <img src={cover?.thumbSrc || cover?.src} alt="" /><span><b>{(uiLanguage === "ja" ? collection.titleJa : collection.titleZh || collection.titleJa).replace(/\n/g, " ")}</b><small>{chapterPhotoIds(collection).length} {ui("张使用", "枚使用")} · {collection.exhibits.length} {ui("章", "章")}</small></span><StatusPill status={collection.status} />
                </button>
                {isActive && (
                  <div className="studio-tree-children">
                    <button className={view === "collection" ? "is-current" : ""} type="button" onClick={() => setView("collection")}><FolderOpen size={14} /> {ui("分类概览", "作品集概要")}</button>
                    {collection.exhibits.map((exhibit, index) => <button className={view === "chapter" && exhibit.id === activeExhibit?.id ? "is-current" : ""} type="button" onClick={() => { setSelectedExhibitId(exhibit.id); setView("chapter"); }} key={exhibit.id}><span>{String(index + 1).padStart(2, "0")}</span>{uiLanguage === "ja" ? exhibit.ja : exhibit.zh || exhibit.ja}<small>{exhibit.works.length}</small></button>)}
                  </div>
                )}
              </section>
            );
          })}
        </div>
        <div className="studio-sidebar__footer"><span>LOCAL ONLY</span><small>Ctrl+S {ui("保存", "保存")} · Ctrl+Z {ui("撤销", "元に戻す")}</small></div>
      </aside>

      <main className="studio-main">
        <header className="studio-topbar">
          <div className="studio-breadcrumb"><span>HAKUNE STUDIO</span><i>/</i><b>{viewLabels[view]}</b>{["collection", "chapter"].includes(view) && <><i>/</i><em>{(uiLanguage === "ja" ? activeCollection.titleJa : activeCollection.titleZh || activeCollection.titleJa).replace(/\n/g, " ")}</em></>}</div>
          <div className="studio-topbar__actions">
            <div className="studio-ui-language-switch" role="group" aria-label={ui("编辑器界面语言", "エディター表示言語")}>
              <span>UI</span>
              <button type="button" aria-pressed={uiLanguage === "zh"} onClick={() => setUiLanguage("zh")}>中文</button>
              <i>/</i>
              <button type="button" aria-pressed={uiLanguage === "ja"} onClick={() => setUiLanguage("ja")}>日本語</button>
            </div>
            <div className="studio-ui-theme-switch" role="group" aria-label={ui("编辑器显示模式", "エディター表示モード")}>
              <span>THEME</span>
              <button type="button" aria-pressed={uiTheme === "light"} onClick={() => setUiTheme("light")}><SunDim size={14} /><em>{ui("浅色", "ライト")}</em></button>
              <i>/</i>
              <button type="button" aria-pressed={uiTheme === "dark"} onClick={() => setUiTheme("dark")}><Moon size={14} /><em>{ui("暗色", "ダーク")}</em></button>
            </div>
            <div className="studio-history-actions"><button type="button" onClick={undo} disabled={!historyRef.current.past.length} title={ui("撤销 Ctrl+Z", "元に戻す Ctrl+Z")}><ArrowLeft size={15} /></button><button type="button" onClick={redo} disabled={!historyRef.current.future.length} title={ui("重做 Ctrl+Shift+Z", "やり直す Ctrl+Shift+Z")}><ArrowRight size={15} /></button></div>
            <span className={`studio-save-state is-${saveState}`}>{saveState === "saved" && <Check size={14} />}{saveState === "dirty" ? ui("尚未保存", "未保存") : saveState === "saving" ? ui("保存中…", "保存中…") : saveState === "error" ? ui("保存失败", "保存失敗") : ui("已保存", "保存済み")}</span>
            <button className={`studio-button studio-button--ghost ${previewOpen ? "is-active" : ""}`} type="button" onClick={() => setPreviewOpen((value) => !value)}><Eye size={16} /> {previewOpen ? ui("关闭预览", "プレビューを閉じる") : ui("打开预览", "プレビューを開く")}</button>
            <a className="studio-button studio-button--ghost" href="/" target="_blank" rel="noreferrer"><ArrowsOut size={16} /> {ui("打开网站", "サイトを開く")}</a>
            <button className="studio-button studio-button--primary" type="button" onClick={save} disabled={saveState === "saving" || saveState === "saved"}><FloppyDisk size={16} /> {ui("保存", "保存")}</button>
          </div>
        </header>

        <div className={`studio-workspace ${previewOpen ? "is-preview-open" : ""} ${previewExpanded ? "is-preview-expanded" : ""}`}>
          <section className="studio-editor" ref={editorRef}>
            <div className="studio-view-stage" key={studioViewKey}>
              {view === "site" && <SitePanel draft={draft} mutate={mutate} />}
              {view === "collection" && <CollectionPanel draft={draft} selectedId={activeCollection.id} mutate={mutate} setView={setView} setSelectedExhibitId={setSelectedExhibitId} />}
              {view === "chapter" && <ChapterPanel draft={draft} selectedCollectionId={activeCollection.id} selectedExhibitId={activeExhibit?.id || ""} setSelectedExhibitId={setSelectedExhibitId} setSelectedPhotoId={setSelectedPhotoId} setView={setView} mutate={mutate} />}
              {view === "photos" && <PhotosPanel draft={draft} selectedPhotoId={selectedPhotoId} setSelectedPhotoId={setSelectedPhotoId} mutate={mutate} />}
              {view === "social" && <SocialAdminPanel draft={draft} language={uiLanguage} ui={ui} />}
            </div>
          </section>

          {previewOpen && <aside className="studio-preview">
            <header><div className="studio-preview__meta"><span>LIVE PREVIEW</span><small>{uiLanguage === "ja" ? previewDevices[previewDevice].labelJa : previewDevices[previewDevice].labelZh} · {Math.round(previewScale * 100)}%</small></div><div className="studio-preview__controls"><div className="studio-device-switcher" role="group" aria-label={ui("预览设备", "プレビュー端末")}><button type="button" aria-pressed={previewDevice === "desktop"} onClick={() => setPreviewDevice("desktop")}><Desktop size={15} /><span>{ui("桌面", "デスクトップ")}</span></button><button type="button" aria-pressed={previewDevice === "mobile"} onClick={() => setPreviewDevice("mobile")}><DeviceMobile size={15} /><span>{ui("手机", "モバイル")}</span></button></div><button type="button" onClick={() => setPreviewExpanded((value) => !value)}>{previewExpanded ? <ArrowsIn size={16} /> : <ArrowsOut size={16} />}<span>{previewExpanded ? ui("恢复", "元に戻す") : ui("放大", "拡大")}</span></button></div></header>
            <div className="studio-preview__canvas" ref={previewCanvasRef}><div className={`studio-preview__stage is-${previewDevice}`} style={{ width: `${previewDevices[previewDevice].width * previewScale}px`, height: `${previewDevices[previewDevice].height * previewScale}px`, "--preview-scale": previewScale }}><iframe key={`${previewRevision}-${previewDevice}`} ref={previewRef} title={ui("网站实时预览", "サイトのライブプレビュー")} style={{ width: `${previewDevices[previewDevice].width}px`, height: `${previewDevices[previewDevice].height}px` }} src={`/?studioPreview=1&revision=${previewRevision}`} onLoad={() => previewRef.current?.contentWindow?.postMessage({ type: "hakune-preview", content: draft, focusPhotoId: previewFocusPhotoId, focusCategoryId: previewFocusCategoryId, previewCollectionId }, window.location.origin)} /></div></div>
          </aside>}
        </div>
      </main>
    </div>
    </StudioUiContext.Provider>
  );
}

