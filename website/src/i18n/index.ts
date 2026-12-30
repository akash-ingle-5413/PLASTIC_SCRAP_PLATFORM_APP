import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './en.json';
import hi from './hi.json';
import mr from './mr.json';

export const LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'hi', label: 'हिन्दी' },
  { code: 'mr', label: 'मराठी' },
];

const STORAGE_KEY = 'scrapwala-language';

// The language chosen on the last visit, or English
function getSavedLanguage(): string {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return LANGUAGES.some((l) => l.code === saved) ? (saved as string) : 'en';
  } catch {
    return 'en';
  }
}

const startLanguage = getSavedLanguage();
document.documentElement.lang = startLanguage;

// Remember the choice whenever the visitor changes the language
i18n.on('languageChanged', (code) => {
  document.documentElement.lang = code;
  try {
    localStorage.setItem(STORAGE_KEY, code);
  } catch {
    // The website still works if the browser blocks storage
  }
});

i18n.use(initReactI18next).init({
  resources: {
    en: { translation: en },
    hi: { translation: hi },
    mr: { translation: mr },
  },
  lng: startLanguage,
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
});

export default i18n;