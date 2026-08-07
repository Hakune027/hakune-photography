import { Circle, Square, StarFour } from "@phosphor-icons/react";

const spaceMarkIcons = {
  circle: Circle,
  square: Square,
  star: StarFour,
};

export function ExhibitNote({ exhibit, language }) {
  const MarkIcon = spaceMarkIcons[exhibit.mark] || Square;
  const localNote = language === "zh" ? exhibit.noteZh || exhibit.noteJa : exhibit.noteJa || exhibit.noteZh;
  if (!localNote && !exhibit.noteEn) return null;

  return (
    <div className={`exhibit__note exhibit__note--${exhibit.mark || "square"}`}>
      <MarkIcon size={18} weight="thin" />
      <div>
        {localNote && <span lang={language === "zh" ? "zh-CN" : "ja"}>{localNote}</span>}
        {exhibit.noteEn && <span>{exhibit.noteEn}</span>}
      </div>
    </div>
  );
}
