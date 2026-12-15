import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';

import { isLang, LANGS, setLang } from '../lib/i18n';
import type { Lang } from '../lib/i18n';
import { Segment } from './kit';

const KEY = 'lang.v1';

const Ctx = createContext<{ lang: Lang; change: (l: Lang) => void }>({ lang: 'hinglish', change: () => {} });

/** The language this phone last chose, read without any screen (the background tracker needs it too). */
export async function loadSavedLang(): Promise<Lang> {
  try {
    const saved = await AsyncStorage.getItem(KEY);
    return isLang(saved) ? saved : 'hinglish';
  } catch {
    return 'hinglish';
  }
}

/**
 * Holds this phone's language. Changing it redraws every screen from scratch, so each sentence is
 * looked up again in the new language.
 */
export function LangProvider({ children }: { children: React.ReactNode }) {
  const [lang, setState] = useState<Lang | null>(null);

  useEffect(() => {
    let alive = true;
    void loadSavedLang().then((l) => {
      if (!alive) return;
      setLang(l);
      setState(l);
    });
    return () => {
      alive = false;
    };
  }, []);

  const change = useCallback((l: Lang) => {
    setLang(l);
    setState(l);
    void AsyncStorage.setItem(KEY, l).catch(() => {});
  }, []);

  if (!lang) return null;
  return (
    <Ctx.Provider value={{ lang, change }}>
      <React.Fragment key={lang}>{children}</React.Fragment>
    </Ctx.Provider>
  );
}

export function useLang() {
  return useContext(Ctx);
}

/** Hinglish | हिंदी */
export function LangSwitch({ dark, style }: { dark?: boolean; style?: StyleProp<ViewStyle> }) {
  const { lang, change } = useLang();
  return <Segment options={LANGS} value={lang} onChange={change} dark={dark} style={style} />;
}
