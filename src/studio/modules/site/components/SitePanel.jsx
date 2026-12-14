import { useMemo, useState } from "react";
import { CaretDown, Check } from "@phosphor-icons/react";
import { normalizeHeroCoverPreset } from "../../../../shared/layouts/hero-cover-presets.js";
import { defaultSiteIcon } from "../../../../shared/site-assets.js";
import { heroCoverPresets } from "../../../config";
import { studioPublicNumberLabel, studioPublicNumberMap } from "../../../utils";
import { AboutAvatarField, LocalImageAssetField } from "../../assets/index.js";
import { HeroCoverPresetPreview, CoverPhotoPicker } from "../../covers/index.js";
import { Field, SelectField } from "../../forms/index.js";
import { LanguageTabs, PanelHeading, StudioCard } from "../../layout/index.js";
import { useStudioLanguage } from "../../core/index.js";
import { InteractionSoundSettings } from "./InteractionSoundSettings.jsx";
import { SeasonalAtmosphereSettings } from "./SeasonalAtmosphereSettings.jsx";

export function SitePanel({ draft, mutate }) {
  const { language: uiLanguage, ui } = useStudioLanguage();
  const [section, setSection] = useState("home");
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

  const sections = [
    { id: "home", label: ui("首页与文案", "ホーム・文言") },
    { id: "identity", label: ui("站点与图标", "基本情報") },
    { id: "appearance", label: ui("外观与音效", "外観・効果音") },
  ];

  return (
    <div className="studio-panel-content studio-panel-content--site">
      <PanelHeading
        title={ui("网站设置", "サイト設定")}
        action={
          <div className="studio-subtabs" role="tablist" aria-label={ui("网站设置分组", "サイト設定グループ")}>
            {sections.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={section === item.id}
                onClick={() => setSection(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
        }
      />

      {section === "home" && (
        <div className="studio-stack">
          <StudioCard
            title={ui("首页封面", "ホームカバー")}
            action={draft.site.heroPhotoId ? (
              <button className="studio-text-button" type="button" onClick={() => updateSite("heroPhotoId", "")}>
                {ui("恢复跟随主分类", "主作品集に連動")}
              </button>
            ) : null}
          >
            <div className="studio-home-cover-settings">
              <div className="studio-home-cover-photo">
                <button type="button" className="studio-home-cover-photo__button" onClick={() => setCoverPickerOpen(true)}>
                  <span className="studio-home-cover-photo__image">
                    {heroPhoto && <img src={heroPhoto.thumbSrc || heroPhoto.src} alt="" />}
                    <i>{draft.site.heroPhotoId ? ui("独立封面", "個別") : ui("跟随主分类", "連動")}</i>
                  </span>
                  <span className="studio-home-cover-photo__copy">
                    <small>{ui("主封面照片", "メインカバー写真")}</small>
                    <b>{heroPhoto?.zh || heroPhoto?.ja || heroPhoto?.en || ui("未命名", "名称未設定")}</b>
                    <em>{ui("公开", "公開")} {studioPublicNumberLabel(publicNumberMap.get(heroPhoto?.id))} · {ui("索引", "索引")} {heroPhoto?.id || "—"}</em>
                  </span>
                  <CaretDown size={15} />
                </button>
              </div>

              <div className="studio-hero-presets">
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

          <StudioCard
            title={ui("多语言文案", "多言語テキスト")}
            action={<LanguageTabs value={language} onChange={setLanguage} />}
          >
            <div className="studio-copy-workspace">
              <section>
                <h3>{ui("首页", "ホーム")}</h3>
                <div className="studio-form-grid studio-form-grid--single">
                  {heroFields.eyebrow && <Field label={ui("眉题", "アイブロウ")} value={draft.site[heroFields.eyebrow] || ""} onChange={(value) => updateSite(heroFields.eyebrow, value)} />}
                  <Field
                    label={ui("主标题", "メインタイトル")}
                    value={draft.site[heroFields.title] || ""}
                    onChange={(value) => updateSite(heroFields.title, value)}
                    multiline
                    rows={2}
                    hint={ui("回车换行可控制断行", "Enterで手動改行")}
                  />
                  <Field label={ui("入口按钮", "入口ボタン")} value={draft.site[heroFields.action] || ""} onChange={(value) => updateSite(heroFields.action, value)} />
                </div>
              </section>
              <section>
                <h3>{ui("关于与页脚", "紹介・フッター")}</h3>
                <div className="studio-form-grid studio-form-grid--single">
                  {language === "ja" && <Field label={ui("作者名称（共用）", "作者名（共通）")} value={draft.site.aboutName} onChange={(value) => updateSite("aboutName", value)} />}
                  {aboutFields.label && <Field label={ui("关于标签", "紹介ラベル")} value={draft.site[aboutFields.label] || ""} onChange={(value) => updateSite(aboutFields.label, value)} />}
                  {aboutFields.lead && <Field label={ui("作者短句", "作者の短文")} value={draft.site[aboutFields.lead] || ""} onChange={(value) => updateSite(aboutFields.lead, value)} />}
                  <Field label={ui("作者介绍", "作者紹介")} value={draft.site[aboutFields.body] || ""} onChange={(value) => updateSite(aboutFields.body, value)} multiline rows={4} />
                  {aboutFields.footer && <Field label={ui("页脚文字", "フッター文言")} value={draft.site[aboutFields.footer] || ""} onChange={(value) => updateSite(aboutFields.footer, value)} />}
                </div>
              </section>
            </div>
          </StudioCard>
        </div>
      )}

      {section === "identity" && (
        <div className="studio-stack">
          <StudioCard title={ui("站点信息", "サイト情報")}>
            <div className="studio-form-grid">
              <Field label={ui("档案名称", "アーカイブ名")} value={draft.site.archiveName} onChange={(value) => updateSite("archiveName", value)} />
              <Field
                label={ui("浏览器标签名", "ブラウザータブ名")}
                value={draft.site.browserTitle || ""}
                onChange={(value) => updateSite("browserTitle", value)}
                placeholder={ui("留空则使用档案名称", "空欄時はアーカイブ名")}
              />
              <SelectField label={ui("首页主分类", "ホームの主作品集")} value={draft.site.defaultCollectionId} onChange={(value) => updateSite("defaultCollectionId", value)}>
                {draft.collections.map((item) => <option value={item.id} key={item.id}>{item.titleZh?.replace(/\n/g, " ") || item.titleJa.replace(/\n/g, " ")}</option>)}
              </SelectField>
              <Field label={ui("联系邮箱", "連絡先メール")} value={draft.site.contactEmail || "2228055359@qq.com"} onChange={(value) => updateSite("contactEmail", value)} />
              <div className="studio-form-span-2">
                <Field
                  label={ui("外部分享简介", "外部共有の説明")}
                  value={draft.site.shareDescription || ""}
                  onChange={(value) => updateSite("shareDescription", value)}
                  hint={ui("用于链接卡片与搜索结果，修改后需重新构建部署", "リンクカード用。変更後は再ビルド・再デプロイが必要")}
                  multiline
                  rows={2}
                />
              </div>
            </div>
          </StudioCard>

          <div className="studio-two-col">
            <StudioCard title={ui("网页图标", "サイトアイコン")}>
              <LocalImageAssetField
                value={draft.site.faviconSrc || ""}
                fallbackSrc={defaultSiteIcon}
                onChange={(value) => updateSite("faviconSrc", value)}
                previewShape="square"
                maxSide={256}
                outputType="image/png"
                quality={1}
                square
                uploadLabelZh="上传图标"
                uploadLabelJa="アイコンを選択"
                replaceLabelZh="更换图标"
                replaceLabelJa="変更"
                removeLabelZh="恢复默认"
                removeLabelJa="既定に戻す"
                hintZh="自动缩放为方形图标"
                hintJa="正方形アイコンへ自動調整"
              />
            </StudioCard>

            <StudioCard title={ui("关于页头像", "紹介ページのポートレート")}>
              <AboutAvatarField
                value={draft.site.aboutAvatarSrc || ""}
                alt={draft.site.aboutAvatarAlt || ""}
                onChange={(value) => updateSite("aboutAvatarSrc", value)}
                onAltChange={(value) => updateSite("aboutAvatarAlt", value)}
              />
            </StudioCard>
          </div>
        </div>
      )}

      {section === "appearance" && (
        <div className="studio-stack">
          <div className="studio-two-col">
            <StudioCard title={ui("视觉参数", "表示設定")}>
              <div className="studio-color-grid">
                {[["paper", ui("纸张", "背景")], ["ink", ui("文字", "文字")], ["muted", ui("辅助文字", "補助文字")], ["accent", ui("强调色", "アクセント")]].map(([key, label]) => (
                  <label className="studio-color" key={key}>
                    <input type="color" value={draft.theme[key]} onChange={(event) => updateTheme(key, event.target.value)} />
                    <span>{label}</span>
                    <code>{draft.theme[key]}</code>
                  </label>
                ))}
              </div>
              <div className="studio-range-grid studio-range-grid--stacked">
                <label className="studio-range">
                  <span>{ui("背景线条透明度", "背景線の不透明度")} <b>{draft.theme.ambientOpacity}</b></span>
                  <input type="range" min="0" max="0.8" step="0.05" value={draft.theme.ambientOpacity} onChange={(event) => updateTheme("ambientOpacity", Number(event.target.value))} />
                </label>
                <label className="studio-range">
                  <span>{ui("漂浮周期", "浮遊周期")} <b>{draft.theme.motionSeconds} {ui("秒", "秒")}</b></span>
                  <input type="range" min="30" max="140" step="2" value={draft.theme.motionSeconds} onChange={(event) => updateTheme("motionSeconds", Number(event.target.value))} />
                </label>
              </div>
            </StudioCard>

            <InteractionSoundSettings
              volumes={draft.site.soundVolumes}
              legacyVolume={draft.site.soundVolume}
              onChange={(value) => updateSite("soundVolumes", value)}
            />
          </div>

          <SeasonalAtmosphereSettings
            settings={draft.site.seasonalAtmosphere}
            onChange={(value) => updateSite("seasonalAtmosphere", value)}
          />
        </div>
      )}

      {coverPickerOpen && (
        <CoverPhotoPicker
          photos={draft.photos}
          value={heroPhoto?.id || ""}
          publicNumberMap={publicNumberMap}
          onSelect={(photoId) => updateSite("heroPhotoId", photoId)}
          onClose={() => setCoverPickerOpen(false)}
        />
      )}
    </div>
  );
}
