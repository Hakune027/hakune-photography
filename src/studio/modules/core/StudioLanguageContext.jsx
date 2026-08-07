import { createContext, useMemo } from "react";
import { createStudioTranslator, normalizeStudioLanguage } from "./studio-language.js";

export const StudioLanguageContext = createContext(null);

export function StudioLanguageProvider({ language, children }) {
  const value = useMemo(() => {
    const normalizedLanguage = normalizeStudioLanguage(language);
    return {
      language: normalizedLanguage,
      ui: createStudioTranslator(normalizedLanguage),
    };
  }, [language]);

  return (
    <StudioLanguageContext.Provider value={value}>
      {children}
    </StudioLanguageContext.Provider>
  );
}
