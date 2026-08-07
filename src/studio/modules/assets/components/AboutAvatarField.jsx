import { useStudioLanguage } from "../../core/index.js";
import { Field } from "../../forms/FormFields";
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
