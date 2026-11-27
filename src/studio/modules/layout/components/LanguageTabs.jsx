import { useStudioLanguage } from "../../core/index.js";

const shortLanguageLabels = {
  zh: { zh: "中文", ja: "中国語" },
  ja: { zh: "日本語", ja: "日本語" },
  en: { zh: "EN", ja: "EN" },
};

export function LanguageTabs({ value, onChange, languages = ["zh", "ja", "en"] }) {
  const { language: uiLanguage, ui } = useStudioLanguage();
  return (
    <div className="studio-language-tabs" role="tablist" aria-label={ui("编辑语言", "編集する言語")}>
      {languages.map((language) => (
        <button
          type="button"
          role="tab"
          aria-selected={value === language}
          onClick={() => onChange(language)}
          key={language}
        >
          {shortLanguageLabels[language]?.[uiLanguage] || language.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
