from dataclasses import dataclass
import re


@dataclass(frozen=True)
class DetectedLanguage:
    language: str
    native_name: str
    code: str
    script: str
    direction: str = "ltr"
    confidence: float = 0.0
    auto_detected: bool = True

    def to_dict(self) -> dict[str, object]:
        return {
            "language": self.language,
            "native_name": self.native_name,
            "code": self.code,
            "script": self.script,
            "direction": self.direction,
            "confidence": round(self.confidence, 2),
            "auto_detected": self.auto_detected,
        }


RTL_LANGUAGES = {"ar", "ur", "fa", "he"}

SUPPORTED_LANGUAGE_META: dict[str, tuple[str, str, str]] = {
    # lowercase key -> (canonical English name, native name, BCP-47 code)
    "english": ("English", "English", "en"),
    "hinglish": ("Hinglish", "Hinglish", "hi-Latn"),
    "hindi": ("Hindi", "हिन्दी", "hi"),
    "marathi": ("Marathi", "मराठी", "mr"),
    "bengali": ("Bengali", "বাংলা", "bn"),
    "tamil": ("Tamil", "தமிழ்", "ta"),
    "telugu": ("Telugu", "తెలుగు", "te"),
    "gujarati": ("Gujarati", "ગુજરાતી", "gu"),
    "kannada": ("Kannada", "ಕನ್ನಡ", "kn"),
    "malayalam": ("Malayalam", "മലയാളം", "ml"),
    "punjabi": ("Punjabi", "ਪੰਜਾਬੀ", "pa"),
    "odia": ("Odia", "ଓଡ଼ିଆ", "or"),
    "urdu": ("Urdu", "اردو", "ur"),
    "arabic": ("Arabic", "العربية", "ar"),
    "persian": ("Persian", "فارسی", "fa"),
    "hebrew": ("Hebrew", "עברית", "he"),
    "russian": ("Russian", "Русский", "ru"),
    "ukrainian": ("Ukrainian", "Українська", "uk"),
    "greek": ("Greek", "Ελληνικά", "el"),
    "japanese": ("Japanese", "日本語", "ja"),
    "korean": ("Korean", "한국어", "ko"),
    "chinese": ("Chinese", "中文", "zh"),
    "thai": ("Thai", "ไทย", "th"),
    "spanish": ("Spanish", "Español", "es"),
    "french": ("French", "Français", "fr"),
    "german": ("German", "Deutsch", "de"),
    "portuguese": ("Portuguese", "Português", "pt"),
    "italian": ("Italian", "Italiano", "it"),
    "dutch": ("Dutch", "Nederlands", "nl"),
    "turkish": ("Turkish", "Türkçe", "tr"),
    "indonesian": ("Indonesian", "Bahasa Indonesia", "id"),
    "vietnamese": ("Vietnamese", "Tiếng Việt", "vi"),
    "polish": ("Polish", "Polski", "pl"),
}

_SCRIPT_RANGES: list[tuple[str, re.Pattern[str]]] = [
    ("hiragana_katakana", re.compile(r"[\u3040-\u30ff\u31f0-\u31ff]")),
    ("hangul", re.compile(r"[\uac00-\ud7af\u1100-\u11ff\u3130-\u318f]")),
    ("han", re.compile(r"[\u4e00-\u9fff]")),
    ("devanagari", re.compile(r"[\u0900-\u097f]")),
    ("bengali", re.compile(r"[\u0980-\u09ff]")),
    ("gurmukhi", re.compile(r"[\u0a00-\u0a7f]")),
    ("gujarati", re.compile(r"[\u0a80-\u0aff]")),
    ("odia", re.compile(r"[\u0b00-\u0b7f]")),
    ("tamil", re.compile(r"[\u0b80-\u0bff]")),
    ("telugu", re.compile(r"[\u0c00-\u0c7f]")),
    ("kannada", re.compile(r"[\u0c80-\u0cff]")),
    ("malayalam", re.compile(r"[\u0d00-\u0d7f]")),
    ("thai", re.compile(r"[\u0e00-\u0e7f]")),
    ("arabic", re.compile(r"[\u0600-\u06ff\u0750-\u077f\u08a0-\u08ff]")),
    ("hebrew", re.compile(r"[\u0590-\u05ff]")),
    ("cyrillic", re.compile(r"[\u0400-\u04ff]")),
    ("greek", re.compile(r"[\u0370-\u03ff]")),
]

_WORD_MARKERS: dict[str, set[str]] = {
    "hinglish": {
        "kya", "hai", "hain", "kaise", "samjhao", "samajh", "samajhna", "batao", "batana",
        "mujhe", "mera", "meri", "mere", "kaam", "karta", "karti", "karte", "hota", "hoti",
        "hote", "karo", "karna", "nahi", "nhi", "aur", "mein", "yeh", "woh", "iska", "iski",
        "isko", "kitna", "kyun", "kyu", "agar", "toh", "wala", "wali", "sikhao", "padhao",
        "aaj", "hum", "tum", "aap", "chahiye", "saktha", "sakta", "karke", "dikhao", "banaye",
        "banao", "ek", "ko", "se", "par", "pe", "bhai", "yaar", "thoda", "zyada", "kam",
        "matlab", "udaaharan", "sawal", "jawab", "naye", "kuch",
    },
    "spanish": {
        "el", "la", "los", "las", "de", "que", "en", "por", "para", "con", "una", "uno",
        "como", "cómo", "qué", "explica", "explícame", "muestra", "simula", "simulación",
        "funciona", "sobre", "entre", "desde", "hasta", "pero", "más", "muy", "está", "son",
        "este", "esta", "quiero", "entender", "aprender", "hola", "gracias",
    },
    "french": {
        "le", "la", "les", "de", "des", "du", "un", "une", "et", "est", "en", "pour",
        "avec", "dans", "sur", "que", "qui", "quoi", "comment", "explique", "expliquez",
        "montre", "fonctionne", "bonjour", "merci", "apprendre", "comprendre", "très", "plus",
        "cette", "mais", "pas", "nous", "vous", "sont",
    },
    "german": {
        "der", "die", "das", "den", "dem", "des", "ein", "eine", "und", "ist", "sind",
        "mit", "für", "von", "auf", "wie", "was", "warum", "erkläre", "erklär", "zeige",
        "funktioniert", "bitte", "danke", "hallo", "nicht", "auch", "noch", "oder", "aber",
        "verstehen", "lernen", "beispiel", "simulation",
    },
    "portuguese": {
        "o", "a", "os", "as", "um", "uma", "de", "do", "da", "em", "no", "na", "por",
        "para", "com", "como", "que", "explique", "mostre", "funciona", "simulação", "não",
        "mais", "muito", "está", "são", "quero", "entender", "aprender", "olá", "obrigado",
    },
    "italian": {
        "il", "lo", "la", "i", "gli", "le", "di", "del", "della", "un", "una", "che",
        "per", "con", "come", "cosa", "spiega", "mostra", "funziona", "non", "più", "molto",
        "sono", "questo", "questa", "voglio", "capire", "imparare", "ciao", "grazie",
    },
    "dutch": {
        "de", "het", "een", "van", "en", "in", "met", "voor", "op", "hoe", "wat", "waarom",
        "leg", "uit", "laat", "zien", "werkt", "niet", "ook", "maar", "zijn", "dit", "dat",
        "begrijpen", "leren", "hallo", "dank",
    },
    "turkish": {
        "ve", "bir", "bu", "için", "ile", "nasıl", "nedir", "neden", "anlat", "göster",
        "çalışır", "değil", "çok", "daha", "gibi", "olan", "ben", "sen", "merhaba", "teşekkür",
    },
    "indonesian": {
        "dan", "yang", "di", "ke", "dari", "untuk", "dengan", "ini", "itu", "apa",
        "bagaimana", "mengapa", "jelaskan", "tunjukkan", "bekerja", "tidak", "saya",
        "kamu", "bisa", "adalah", "halo", "terima", "kasih", "belajar", "paham",
    },
    "vietnamese": {
        "là", "và", "của", "cho", "với", "trong", "này", "đó", "như", "thế", "nào",
        "giải", "thích", "cho", "tôi", "không", "được", "một", "các", "cách", "hoạt", "động",
    },
    "polish": {
        "i", "w", "na", "z", "do", "nie", "się", "jak", "co", "dlaczego", "wyjaśnij",
        "pokaż", "działa", "jest", "są", "dla", "bardzo", "czy", "to", "cześć", "dziękuję",
    },
}

_DIACRITIC_HINTS: list[tuple[str, re.Pattern[str]]] = [
    ("vietnamese", re.compile(r"[ăâđêôơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]", re.I)),
    ("turkish", re.compile(r"[ğışçöüĞİŞÇÖÜ]")),
    ("polish", re.compile(r"[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]")),
    ("german", re.compile(r"[ßäöüÄÖÜ]")),
    ("spanish", re.compile(r"[ñ¿¡áéíóúÑÁÉÍÓÚ]")),
    ("portuguese", re.compile(r"[ãõçáéíóúâêôÃÕÇÁÉÍÓÚÂÊÔ]")),
    ("french", re.compile(r"[àâæçéèêëîïôœùûüÿÀÂÆÇÉÈÊËÎÏÔŒÙÛÜŸ]")),
]

_MARATHI_WORDS = {"आहे", "नाही", "कसे", "काय", "मला", "माहिती", "सांगा", "समजावून", "आणि", "मध्ये"}
_URDU_CHARS = re.compile(r"[ٹڈڑںےھہ]")
_PERSIAN_CHARS = re.compile(r"[گپچژ]")
_UKRAINIAN_CHARS = re.compile(r"[іїєґІЇЄҐ]")
_TOKEN_RE = re.compile(r"[^\W\d_]+", re.UNICODE)


def _make_lang(key: str, script: str, confidence: float, auto_detected: bool = True) -> DetectedLanguage:
    name, native, code = SUPPORTED_LANGUAGE_META.get(key, ("English", "English", "en"))
    return DetectedLanguage(
        language=name,
        native_name=native,
        code=code,
        script=script,
        direction="rtl" if code in RTL_LANGUAGES else "ltr",
        confidence=confidence,
        auto_detected=auto_detected,
    )


def is_auto_language(value: str | None) -> bool:
    if not value:
        return True
    norm = value.strip().lower()
    return norm in {"", "auto", "auto-detect", "autodetect", "detect"}


def detect_language(text: str | None) -> DetectedLanguage:
    """Fast, zero-dependency language & script detector for global multilingual input."""
    sample = (text or "").strip()
    if not sample:
        return _make_lang("english", "latin", 0.5, auto_detected=True)

    counts: dict[str, int] = {}
    for script_name, pattern in _SCRIPT_RANGES:
        n = len(pattern.findall(sample))
        if n > 0:
            counts[script_name] = n

    # Non-Latin script detection takes priority
    if counts.get("hiragana_katakana", 0) > 0:
        return _make_lang("japanese", "japanese", 0.99)
    if counts.get("hangul", 0) > 0:
        return _make_lang("korean", "hangul", 0.99)
    if counts.get("han", 0) > 0:
        return _make_lang("chinese", "han", 0.96)
    if counts.get("devanagari", 0) > 0:
        if any(w in sample for w in _MARATHI_WORDS):
            return _make_lang("marathi", "devanagari", 0.95)
        return _make_lang("hindi", "devanagari", 0.97)
    if counts.get("bengali", 0) > 0:
        return _make_lang("bengali", "bengali", 0.98)
    if counts.get("gurmukhi", 0) > 0:
        return _make_lang("punjabi", "gurmukhi", 0.98)
    if counts.get("gujarati", 0) > 0:
        return _make_lang("gujarati", "gujarati", 0.98)
    if counts.get("odia", 0) > 0:
        return _make_lang("odia", "odia", 0.98)
    if counts.get("tamil", 0) > 0:
        return _make_lang("tamil", "tamil", 0.98)
    if counts.get("telugu", 0) > 0:
        return _make_lang("telugu", "telugu", 0.98)
    if counts.get("kannada", 0) > 0:
        return _make_lang("kannada", "kannada", 0.98)
    if counts.get("malayalam", 0) > 0:
        return _make_lang("malayalam", "malayalam", 0.98)
    if counts.get("thai", 0) > 0:
        return _make_lang("thai", "thai", 0.98)
    if counts.get("arabic", 0) > 0:
        if _URDU_CHARS.search(sample):
            return _make_lang("urdu", "arabic", 0.96)
        if _PERSIAN_CHARS.search(sample):
            return _make_lang("persian", "arabic", 0.95)
        return _make_lang("arabic", "arabic", 0.97)
    if counts.get("hebrew", 0) > 0:
        return _make_lang("hebrew", "hebrew", 0.98)
    if counts.get("cyrillic", 0) > 0:
        if _UKRAINIAN_CHARS.search(sample):
            return _make_lang("ukrainian", "cyrillic", 0.97)
        return _make_lang("russian", "cyrillic", 0.96)
    if counts.get("greek", 0) > 0:
        return _make_lang("greek", "greek", 0.98)

    # Latin-script language scoring via stopwords & distinctive diacritics
    tokens = [t.lower() for t in _TOKEN_RE.findall(sample)]
    if not tokens:
        return _make_lang("english", "latin", 0.5)

    scores: dict[str, float] = {}
    token_set = set(tokens)
    for lang_key, markers in _WORD_MARKERS.items():
        hits = sum(1 for t in tokens if t in markers)
        unique_hits = len(token_set & markers)
        if hits > 0:
            scores[lang_key] = hits * 1.2 + unique_hits * 0.8

    for lang_key, pattern in _DIACRITIC_HINTS:
        hits = len(pattern.findall(sample))
        if hits > 0:
            # Stronger boost for highly language-specific diacritics
            weight = 2.6 if lang_key in {"vietnamese", "turkish", "polish", "german"} else 1.1
            scores[lang_key] = scores.get(lang_key, 0.0) + hits * weight

    if scores:
        best_lang, best_score = max(scores.items(), key=lambda kv: kv[1])
        # Strong Hinglish trigger even on short 2-word prompts like "physics samjhao"
        if best_lang == "hinglish" and best_score >= 2.0:
            conf = min(0.95, 0.65 + best_score * 0.06)
            return _make_lang("hinglish", "latin", conf)
        if best_score >= 3.0 or (best_score >= 2.4 and len(tokens) <= 5):
            conf = min(0.93, 0.58 + best_score * 0.05)
            return _make_lang(best_lang, "latin", conf)

    return _make_lang("english", "latin", 0.72)


def resolve_language(text: str | None, requested_language: str | None) -> DetectedLanguage:
    """Resolve effective response language: auto-detect when requested is Auto or non-Latin text is supplied."""
    detected = detect_language(text)

    if is_auto_language(requested_language):
        return detected

    req = (requested_language or "").strip()
    req_low = req.lower()

    # If the user typed a non-Latin script while UI left default "English", seamlessly match their message language!
    if req_low == "english" and detected.script != "latin" and detected.confidence >= 0.9:
        return detected

    # If user explicitly picked English but wrote strongly in Hinglish/another language, match their message
    if req_low == "english" and detected.language != "English" and detected.confidence >= 0.85:
        return detected

    # Match known language name (or return custom user-supplied language verbatim so ANY language works!)
    for key, (name, native, code) in SUPPORTED_LANGUAGE_META.items():
        if req_low in {key, name.lower(), native.lower(), code.lower()}:
            return DetectedLanguage(
                language=name,
                native_name=native,
                code=code,
                script=detected.script,
                direction="rtl" if code in RTL_LANGUAGES else "ltr",
                confidence=1.0,
                auto_detected=False,
            )

    return DetectedLanguage(
        language=req,
        native_name=req,
        code=req_low[:8] or "custom",
        script=detected.script,
        direction="ltr",
        confidence=1.0,
        auto_detected=False,
    )
