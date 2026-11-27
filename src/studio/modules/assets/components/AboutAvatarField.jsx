import { useStudioLanguage } from "../../core/index.js";
import { Field } from "../../forms/index.js";
import { LocalImageAssetField } from "./LocalImageAssetField.jsx";

export function AboutAvatarField({ value = "", alt = "", onChange, onAltChange }) {
  const { ui } = useStudioLanguage();
  return (
    <div className="studio-avatar-editor">
      <LocalImageAssetField
        value={value}
        onChange={onChange}
        previewShape="portrait"
        maxSide={1200}
        outputType="image/webp"
        quality={0.9}
        uploadLabelZh="上传头像"
        uploadLabelJa="画像を選択"
        replaceLabelZh="更换头像"
        replaceLabelJa="変更"
        removeLabelZh="移除"
        removeLabelJa="削除"
        hintZh="压缩后随站点保存，不加入照片库"
        hintJa="圧縮して保存（ライブラリには追加されません）"
      />
      <Field
        label={ui("头像替代文字", "代替テキスト")}
        value={alt}
        onChange={onAltChange}
        placeholder={ui("留空时使用作者名称", "空欄時は作者名")}
      />
    </div>
  );
}
