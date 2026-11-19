import { PreferenceSegmentedControl } from "./PreferenceSegmentedControl.jsx";

export function LanguageSwitcher({ language, onChange }) {
  const labels = language === "ja"
    ? { group: "表示言語", chinese: "中文", japanese: "日本語" }
    : { group: "显示语言", chinese: "中文", japanese: "日本語" };

  return (
    <PreferenceSegmentedControl
      ariaLabel={labels.group}
      className="language-switcher"
      label="LANGUAGE"
      value={language}
      onChange={onChange}
      options={[
        { value: "zh", label: labels.chinese },
        { value: "ja", label: labels.japanese },
      ]}
    />
  );
}
