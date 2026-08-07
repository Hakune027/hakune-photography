import { languageLabels } from "../../../config";
import { useStudioLanguage } from "../../core/index.js";

export function LanguageTabs({ value, onChange, languages = ["zh", "ja", "en"] }) {
  const { language: uiLanguage, ui } = useStudioLanguage();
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
