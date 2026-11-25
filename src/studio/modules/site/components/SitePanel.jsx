import { useMemo, useState } from "react";
import { CaretDown, Check } from "@phosphor-icons/react";
import { defaultSiteIcon } from "../../../../site-assets";
import { heroCoverPresets, normalizeHeroCoverPreset } from "../../../config";
import { studioPublicNumberLabel, studioPublicNumberMap } from "../../../utils";
import { AboutAvatarField, LocalImageAssetField } from "../../assets/index.js";
import { HeroCoverPresetPreview, CoverPhotoPicker } from "../../covers/index.js";
import { Field, SelectField } from "../../forms/index.js";
import { LanguageTabs, PanelHeading, StudioCard } from "../../layout/index.js";
import { useStudioLanguage } from "../../core/index.js";
import { InteractionSoundSettings } from "./InteractionSoundSettings.jsx";

export function SitePanel({ draft, mutate }) {
  const { language: uiLanguage, ui } = useStudioLanguage();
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

          <InteractionSoundSettings volumes={draft.site.soundVolumes} legacyVolume={draft.site.soundVolume} onChange={(value) => updateSite("soundVolumes", value)} />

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
                <Field
                  label={ui("主标题", "メインタイトル")}
                  value={draft.site[heroFields.title] || ""}
                  onChange={(value) => updateSite(heroFields.title, value)}
                  multiline
                  rows={2}
                  hint={ui("按回车键手动换行，可控制首页主标题断行。", "Enter キーで手動改行し、ホームのメインタイトルの折返し位置を調整できます。")}
                />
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
