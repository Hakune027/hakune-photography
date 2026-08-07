import { ImageSquare, Trash, UploadSimple } from "@phosphor-icons/react";
import { useStudioLanguage } from "../../core/index.js";
import { useImageAssetUpload } from "../hooks/useImageAssetUpload.js";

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
  const { ui } = useStudioLanguage();
  const upload = useImageAssetUpload({
    onChange,
    maxSide,
    outputType,
    quality,
    square,
    onError: (error) => window.alert(ui(`图片处理失败：${error.message}`, `画像の処理に失敗しました：${error.message}`)),
  });
  const previewSrc = value || fallbackSrc;

  return (
    <div className={`studio-image-asset-editor is-${previewShape}`}>
      <div className={`studio-image-asset-editor__preview${previewSrc ? " has-image" : ""}`}>
        {previewSrc
          ? <img src={previewSrc} alt="" />
          : <ImageSquare size={28} weight="thin" aria-hidden="true" />}
      </div>
      <div className="studio-image-asset-editor__controls">
        <div className="studio-image-asset-editor__actions">
          <label className={`studio-button studio-button--ghost${upload.processing ? " is-disabled" : ""}`}>
            <UploadSimple size={15} />
            {upload.processing ? ui("处理中…", "処理中…") : value ? ui(replaceLabelZh, replaceLabelJa) : ui(uploadLabelZh, uploadLabelJa)}
            <input
              ref={upload.inputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={upload.processing}
              onChange={(event) => upload.processFile(event.target.files?.[0])}
            />
          </label>
          {value && (
            <button className="studio-button studio-button--ghost" type="button" onClick={upload.remove} disabled={upload.processing}>
              <Trash size={15} /> {ui(removeLabelZh, removeLabelJa)}
            </button>
          )}
        </div>
        <small>{ui(hintZh, hintJa)}</small>
      </div>
    </div>
  );
}
