import { useContext } from "react";
import { StudioLanguageContext } from "./StudioLanguageContext.jsx";

export function useStudioLanguage() {
  const context = useContext(StudioLanguageContext);
  if (!context) throw new Error("useStudioLanguage 必须在 StudioLanguageProvider 内使用");
  return context;
}
