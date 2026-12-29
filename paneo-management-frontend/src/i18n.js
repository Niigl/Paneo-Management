import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import LanguageDetector from "i18next-browser-languagedetector";

import de from "./locales/de.json";
import en from "./locales/en.json";

i18n
    .use(LanguageDetector)
    .use(initReactI18next)
    .init({
        resources: {
            de: { translation: de },
            en: { translation: en },
        },
        supportedLngs: ["de", "en"],
        nonExplicitSupportedLngs: true, // de-AT, de-DE usw. zählen als "de"
        fallbackLng: "en",
        detection: {
            order: ["cookie", "localStorage", "navigator"], // Reihenfolge der Suche
            caches: ["cookie"],
            lookupCookie: "lang",
            cookieMinutes: 60 * 24 * 365,
        },
        interpolation: { escapeValue: false },
    });

export default i18n;