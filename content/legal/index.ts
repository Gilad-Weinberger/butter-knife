import type { Locale } from "@/lib/i18n/config";
import integrityEn from "./integrity.en";
import integrityHe from "./integrity.he";
import privacyEn from "./privacy.en";
import privacyHe from "./privacy.he";
import termsEn from "./terms.en";
import termsHe from "./terms.he";
import type { LegalDoc, LegalText } from "./types";

export const LEGAL_TEXTS: Record<LegalDoc, Record<Locale, LegalText>> = {
  privacy: { he: privacyHe, en: privacyEn },
  terms: { he: termsHe, en: termsEn },
  integrity: { he: integrityHe, en: integrityEn },
};
