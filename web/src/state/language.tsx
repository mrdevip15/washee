import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { LANGS, type Lang } from '../../../shared/domain';
import { DICTIONARIES, type Dictionary } from '../../../shared/i18n';
import { device } from '../lib/storage';

interface Language {
  lang: Lang;
  t: Dictionary;
  /** false sampai seseorang memilih bahasa di perangkat ini. */
  chosen: boolean;
  setLang: (lang: Lang) => void;
}

const Ctx = createContext<Language | null>(null);

const saved = (): Lang | null => {
  const value = device.get('lang');
  return LANGS.find((l) => l === value) ?? null;
};

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [choice, setChoice] = useState(saved);
  const lang = choice ?? (navigator.language.toLowerCase().startsWith('en') ? 'en' : 'id');
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  const value = useMemo<Language>(
    () => ({
      lang,
      t: DICTIONARIES[lang],
      chosen: choice !== null,
      setLang: (next) => {
        device.set('lang', next);
        setChoice(next);
      },
    }),
    [lang, choice],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useLanguage() {
  const value = useContext(Ctx);
  if (!value) throw new Error('LanguageProvider');
  return value;
}
export const useT = () => useLanguage().t;
