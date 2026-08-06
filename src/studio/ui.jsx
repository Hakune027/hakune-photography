import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Check, ImageSquare, MagnifyingGlass, Trash, UploadSimple, X } from "@phosphor-icons/react";
import { languageLabels } from "./config";
import { imageAssetDataUrl } from "./media";
import { studioPublicNumberLabel } from "./utils";

export function HeroCoverPresetPreview({ preset, src }) {
  return (
    <span className={`studio-hero-preset-preview studio-hero-preset-preview--${preset}`} aria-hidden="true">
      <i className="studio-hero-preset-preview__copy"><b /><b /><em /></i>
      <i className="studio-hero-preset-preview__image">{src && <img src={src} alt="" />}</i>
      <i className="studio-hero-preset-preview__meta"><b /><b /><b /></i>
    </span>
  );
}



export function RelatedLayoutPreview({ layout }) {
  return (
    <span className={`studio-related-layout-preview studio-related-layout-preview--${layout}`} aria-hidden="true">
      {Array.from({ length: 6 }, (_, index) => <i key={index} />)}
    </span>
  );
}



export const StudioUiContext = createContext({
  language: "zh",
  ui: (zh) => zh,
});



export function useStudioUi() {
  return useContext(StudioUiContext);
}



export function ReadOnlyMetadataItem({ label, value, wide = false }) {
  const { ui } = useStudioUi();
  const isMissing = !String(value || "").trim();
  return (
    <div className={`asset-metadata-item${wide ? " is-wide" : ""}${isMissing ? " is-missing" : ""}`}>
      <span>{label}</span>
      <strong>{String(value || "").trim() || ui("未读取", "未取得")}</strong>
    </div>
  );
}



export function Field({ label, value = "", onChange, multiline = false, type = "text", hint }) {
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



export function SelectField({ label, value, onChange, children }) {
  return (
    <label className="studio-field">
      <span>{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)}>{children}</select>
    </label>
  );
}



export function LocalImageAssetField({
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



export function AboutAvatarField({ value = "", alt = "", onChange, onAltChange }) {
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



export function PanelHeading({ eyebrow, title, description, action }) {
  return (
    <header className="studio-panel-heading">
      <div><span>{eyebrow}</span><h1>{title}</h1><p>{description}</p></div>
      {action}
    </header>
  );
}



export function StudioCard({ eyebrow, title, description, action, children, className = "" }) {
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



export function LanguageTabs({ value, onChange, languages = ["zh", "ja", "en"] }) {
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



export function StatusPill({ status }) {
  const { ui } = useStudioUi();
  return <span className={`studio-status-pill is-${status}`}>{status === "published" ? ui("公开", "公開") : ui("草稿", "下書き")}</span>;
}



export function CoverPhotoPicker({ photos, value, publicNumberMap, onSelect, onClose }) {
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
