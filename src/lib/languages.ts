export interface ScheduledLanguage {
  code: string;
  name: string;
  nativeName: string;
  sarvamSupported: boolean;
}

export const SCHEDULED_LANGUAGES: ScheduledLanguage[] = [
  { code: "en-IN", name: "English", nativeName: "English", sarvamSupported: true },
  { code: "as-IN", name: "Assamese", nativeName: "অসমীয়া", sarvamSupported: true },
  { code: "bn-IN", name: "Bengali", nativeName: "বাংলা", sarvamSupported: true },
  { code: "brx-IN", name: "Bodo", nativeName: "बड़ो", sarvamSupported: true },
  { code: "doi-IN", name: "Dogri", nativeName: "डोगरी", sarvamSupported: true },
  { code: "gu-IN", name: "Gujarati", nativeName: "ગુજરાતી", sarvamSupported: true },
  { code: "hi-IN", name: "Hindi", nativeName: "हिन्दी", sarvamSupported: true },
  { code: "kn-IN", name: "Kannada", nativeName: "ಕನ್ನಡ", sarvamSupported: true },
  { code: "ks-IN", name: "Kashmiri", nativeName: "कॉशुर / کٲشُر", sarvamSupported: true },
  { code: "kok-IN", name: "Konkani", nativeName: "कोंकणी", sarvamSupported: true },
  { code: "mai-IN", name: "Maithili", nativeName: "मैथिली", sarvamSupported: true },
  { code: "ml-IN", name: "Malayalam", nativeName: "മലയാളം", sarvamSupported: true },
  { code: "mni-IN", name: "Manipuri", nativeName: "মৈতৈলোন্", sarvamSupported: true },
  { code: "mr-IN", name: "Marathi", nativeName: "मराठी", sarvamSupported: true },
  { code: "ne-IN", name: "Nepali", nativeName: "नेपाली", sarvamSupported: true },
  { code: "or-IN", name: "Odia", nativeName: "ଓଡ଼ିଆ", sarvamSupported: true },
  { code: "pa-IN", name: "Punjabi", nativeName: "ਪੰਜਾਬੀ", sarvamSupported: true },
  { code: "sa-IN", name: "Sanskrit", nativeName: "संस्कृतम्", sarvamSupported: true },
  { code: "sat-IN", name: "Santali", nativeName: "ᱥᱟᱱᱛᱟᱲᱤ", sarvamSupported: true },
  { code: "sd-IN", name: "Sindhi", nativeName: "سنڌي", sarvamSupported: true },
  { code: "ta-IN", name: "Tamil", nativeName: "தமிழ்", sarvamSupported: true },
  { code: "te-IN", name: "Telugu", nativeName: "తెలుగు", sarvamSupported: true },
  { code: "ur-IN", name: "Urdu", nativeName: "اردو", sarvamSupported: true },
];

export const LANGUAGE_MAP = new Map<string, ScheduledLanguage>(
  SCHEDULED_LANGUAGES.map((lang) => [lang.code, lang]),
);
