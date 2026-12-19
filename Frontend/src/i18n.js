import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { en as spEn, hi as spHi, mr as spMr } from "./features/study-plan/i18n";

const resources = {
  en: { translation: { ...spEn } },
  hi: { translation: { ...spHi } },
  mr: { translation: { ...spMr } },
};

i18n.use(initReactI18next).init({
  resources,
  lng: "en",
  fallbackLng: "en",
  interpolation: {
    escapeValue: false,
  },
});

export default i18n;
