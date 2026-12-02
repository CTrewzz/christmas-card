"use client";

import { createContext, useContext, useEffect, type ReactNode } from "react";
import { TEXT, type Lang } from "@/lib/text";

const TextContext = createContext(TEXT.bg);

/** The app's words in the visitor's language. The root layout picks it on the server. */
export function TextProvider({ lang, children }: { lang: Lang; children: ReactNode }) {
  // <html> sits outside the layout's Suspense, so its lang is set here
  useEffect(() => void (document.documentElement.lang = lang), [lang]);
  return <TextContext value={TEXT[lang]}>{children}</TextContext>;
}

export const useText = () => useContext(TextContext);
