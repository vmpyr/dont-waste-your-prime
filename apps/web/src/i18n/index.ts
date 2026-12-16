import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

const namespaces = import.meta.glob('./en/*.json', { eager: true, import: 'default' }) as Record<
  string,
  Record<string, unknown>
>;

const resources = {
  en: Object.fromEntries(
    Object.entries(namespaces).map(([path, mod]) => {
      const name = path.replace(/^.*\//, '').replace(/\.json$/, '');
      return [name, mod];
    }),
  ),
};

i18n.use(initReactI18next).init({
  resources,
  lng: 'en',
  fallbackLng: 'en',
  ns: ['common'],
  defaultNS: 'common',
  interpolation: { escapeValue: false },
});

export default i18n;
