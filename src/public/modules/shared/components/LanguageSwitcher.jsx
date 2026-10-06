export function LanguageSwitcher({ language, onChange }) {
  return (
    <div className="language-switcher" data-ui-sound="select" role="group" aria-label="显示语言">
      <span>LANGUAGE</span>
      <button type="button" aria-pressed={language === "zh"} onClick={() => onChange("zh")}>中文</button>
      <i>/</i>
      <button type="button" aria-pressed={language === "ja"} onClick={() => onChange("ja")}>日本語</button>
    </div>
  );
}
