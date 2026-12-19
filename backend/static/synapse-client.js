/**
 * jantra.AI Frontend Integration Client (ED-01)
 * Connects the Stitch HTML UI to the FastAPI backend and isolated iframe sandbox.
 */
(function () {
  const PREFS_KEY = "jantra_prefs";

  const ROUTE_MAP = {
    "landing-page/LandingPage.html": "/prototype/synapse_landing_page/code.html",
    "learning-dashboard/LearningDashboard.html": "/prototype/synapse_main_learning_dashboard/code.html",
    "ai-prompt-input/AIPromptInput.html": "/prototype/synapse_ai_prompt_input/code.html",
    "loading-generation/LoadingGeneration.html": "/prototype/synapse_ai_generation_stages/code.html",
    "dynamic-workspace/DynamicLearningWorkspace.html": "/prototype/synapse_dynamic_learning_workspace/code.html",
    "discover-topics/DiscoverTopics.html": "/prototype/synapse_discover_learning_topics/code.html",
    "my-sessions/MyLearningSessions.html": "/prototype/synapse_my_learning_sessions/code.html",
    "settings/Settings.html": "/prototype/synapse_settings/code.html",
    "auth/Auth.html": "/prototype/synapse_login_sign_up/code.html",
    "live-mutation/LiveMutationExperience.html": "/prototype/synapse_live_mutation_experience/code.html",
    "error-recovery/ErrorRecovery.html": "/prototype/synapse_error_recovery_self_healing/code.html",
  };

  function getPrefs() {
    const defaults = {
      fullName: "",
      email: "",
      language: "Auto",
      difficulty: "beginner",
      reduceMotion: false,
      highContrast: true,
      notifications: true,
    };
    try {
      const saved = JSON.parse(localStorage.getItem(PREFS_KEY) || "{}");
      return Object.assign(defaults, saved && typeof saved === "object" ? saved : {});
    } catch {
      return defaults;
    }
  }

  function savePrefs(patch) {
    const next = Object.assign(getPrefs(), patch || {});
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(next));
    } catch {}
    return next;
  }

  function resolveRoute(rawHref) {
    if (!rawHref || rawHref.startsWith("#") || rawHref.startsWith("http")) return rawHref;
    const [pathPart, queryPart] = rawHref.split("?");
    const normalized = pathPart.replace(/^(\.\.\/)+/, "");
    const mapped = ROUTE_MAP[normalized];
    if (!mapped) return rawHref;
    return queryPart ? `${mapped}?${queryPart}` : mapped;
  }

  function rewriteLinks() {
    document.querySelectorAll("a[href]").forEach((anchor) => {
      const href = anchor.getAttribute("href");
      const target = resolveRoute(href);
      if (target !== href) {
        anchor.setAttribute("href", target);
      }
    });
  }

  function makeEventId() {
    if (window.crypto && window.crypto.randomUUID) {
      return `evt_${window.crypto.randomUUID()}`;
    }
    return `evt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  }

  async function apiJson(path, options = {}) {
    const res = await fetch(path, {
      headers: Object.assign({ "Content-Type": "application/json" }, options.headers || {}),
      ...options,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.detail || `API request failed (${res.status})`);
    }
    return data;
  }

  function showToast(message, isError = false) {
    let el = document.getElementById("jantra-toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "jantra-toast";
      el.style.cssText =
        "position:fixed;bottom:20px;right:20px;z-index:9999;max-width:420px;padding:12px 16px;" +
        "border-radius:10px;font-family:Montserrat,sans-serif;font-size:13px;font-weight:500;" +
        "box-shadow:0 8px 24px rgba(0,0,0,0.45);transition:opacity 0.2s ease,transform 0.2s ease;";
      document.body.appendChild(el);
    }
    el.textContent = message;
    el.style.background = isError ? "#4d0f22" : "#001a40";
    el.style.color = isError ? "#ffb3c1" : "#80bfff";
    el.style.border = isError ? "1px solid #ff4d6d" : "1px solid #4dabff";
    el.style.opacity = "1";
    el.style.transform = "translateY(0)";
    clearTimeout(el._timer);
    el._timer = setTimeout(() => {
      el.style.opacity = "0";
      el.style.transform = "translateY(6px)";
    }, 4000);
  }

  function formatRelativeTime(iso) {
    if (!iso) return "";
    const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
    if (diffSec < 60) return "just now";
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
    return `${Math.floor(diffSec / 86400)}d ago`;
  }

  // --- Reusable Public API Client ---

  async function generateLearningExperience(topic, difficulty = "beginner", language = "English") {
    return apiJson("/api/generate", {
      method: "POST",
      body: JSON.stringify({ topic, difficulty, language }),
    });
  }

  async function createPendingSession(topic, difficulty = "beginner", language = "English") {
    return apiJson("/api/generate/session", {
      method: "POST",
      body: JSON.stringify({ topic, difficulty, language }),
    });
  }

  async function listSessions() {
    return apiJson("/api/sessions");
  }

  async function deleteSession(sessionId) {
    return apiJson(`/api/sessions/${encodeURIComponent(sessionId)}`, {
      method: "DELETE",
    });
  }

  function streamGeneration(sessionId, handlers = {}) {
    const source = new EventSource(`/api/generate/${encodeURIComponent(sessionId)}/stream`);
    const eventNames = [
      "status",
      "analysis_complete",
      "ui_generation_started",
      "ui_chunk",
      "validation_complete",
      "generation_complete",
      "error",
    ];
    let closed = false;
    eventNames.forEach((name) => {
      source.addEventListener(name, (evt) => {
        let parsed = {};
        try {
          parsed = JSON.parse(evt.data || "{}");
        } catch {}
        if (typeof handlers[name] === "function") {
          handlers[name](parsed);
        }
        if (name === "generation_complete" || name === "error") {
          closed = true;
          source.close();
        }
      });
    });
    source.onerror = (err) => {
      if (!closed && typeof handlers.onError === "function") {
        handlers.onError(err);
      }
      source.close();
    };
    return () => {
      closed = true;
      source.close();
    };
  }

  async function sendTelemetry(sessionId, eventType, payload) {
    return apiJson(`/api/sessions/${encodeURIComponent(sessionId)}/telemetry`, {
      method: "POST",
      body: JSON.stringify({
        event_id: makeEventId(),
        type: eventType || "LAB_STATE",
        payload: payload || {},
      }),
    });
  }

  async function getTutorResponse(sessionId, message, simulationState = {}, language = "English") {
    return apiJson(`/api/sessions/${encodeURIComponent(sessionId)}/tutor`, {
      method: "POST",
      body: JSON.stringify({
        message,
        simulation_state: simulationState,
        language,
      }),
    });
  }

  async function applyMutation(sessionId, mutationPayload = {}) {
    return apiJson(`/api/sessions/${encodeURIComponent(sessionId)}/mutate`, {
      method: "POST",
      body: JSON.stringify(mutationPayload),
    });
  }

  async function reportRuntimeError(sessionId, errorPayload = {}) {
    return apiJson(`/api/sessions/${encodeURIComponent(sessionId)}/repair`, {
      method: "POST",
      body: JSON.stringify(errorPayload),
    });
  }

  const LANGUAGE_PRESETS = [
    { key: "Auto", label: "Auto-Detect" },
    { key: "English", label: "English" },
    { key: "Hinglish", label: "Hinglish" },
    { key: "Hindi", label: "हिन्दी (Hindi)" },
    { key: "Marathi", label: "मराठी (Marathi)" },
    { key: "Bengali", label: "বাংলা (Bengali)" },
    { key: "Tamil", label: "தமிழ் (Tamil)" },
    { key: "Telugu", label: "తెలుగు (Telugu)" },
    { key: "Gujarati", label: "ગુજરાતી (Gujarati)" },
    { key: "Kannada", label: "ಕನ್ನಡ (Kannada)" },
    { key: "Malayalam", label: "മലയാളം (Malayalam)" },
    { key: "Punjabi", label: "ਪੰਜਾਬੀ (Punjabi)" },
    { key: "Urdu", label: "اردو (Urdu)" },
    { key: "Arabic", label: "العربية (Arabic)" },
    { key: "Spanish", label: "Español" },
    { key: "French", label: "Français" },
    { key: "German", label: "Deutsch" },
    { key: "Portuguese", label: "Português" },
    { key: "Italian", label: "Italiano" },
    { key: "Russian", label: "Русский" },
    { key: "Japanese", label: "日本語" },
    { key: "Korean", label: "한국어" },
    { key: "Chinese", label: "中文" },
    { key: "Turkish", label: "Türkçe" },
    { key: "Indonesian", label: "Indonesia" },
  ];

  const RTL_LANG_NAMES = new Set(["arabic", "urdu", "persian", "hebrew", "ar", "ur", "fa", "he"]);

  function isAutoLang(value) {
    if (!value) return true;
    const norm = String(value).trim().toLowerCase();
    return norm === "" || norm === "auto" || norm === "auto-detect" || norm === "autodetect";
  }

  function detectLanguageLocal(text) {
    const sample = String(text || "").trim();
    if (!sample) return { language: "English", nativeName: "English", dir: "ltr", script: "latin", confidence: 0 };

    // Non-Latin script instant detection
    if (/[\u3040-\u30ff\u31f0-\u31ff]/.test(sample)) return { language: "Japanese", nativeName: "日本語", dir: "ltr", script: "japanese", confidence: 0.99 };
    if (/[\uac00-\ud7af\u1100-\u11ff]/.test(sample)) return { language: "Korean", nativeName: "한국어", dir: "ltr", script: "hangul", confidence: 0.99 };
    if (/[\u4e00-\u9fff]/.test(sample)) return { language: "Chinese", nativeName: "中文", dir: "ltr", script: "han", confidence: 0.96 };
    if (/[\u0900-\u097f]/.test(sample)) {
      const isMarathi = /(आहे|नाही|कसे|काय|मला|माहिती|सांगा|समजावून|आणि|मध्ये)/.test(sample);
      return isMarathi
        ? { language: "Marathi", nativeName: "मराठी", dir: "ltr", script: "devanagari", confidence: 0.95 }
        : { language: "Hindi", nativeName: "हिन्दी", dir: "ltr", script: "devanagari", confidence: 0.97 };
    }
    if (/[\u0980-\u09ff]/.test(sample)) return { language: "Bengali", nativeName: "বাংলা", dir: "ltr", script: "bengali", confidence: 0.98 };
    if (/[\u0a00-\u0a7f]/.test(sample)) return { language: "Punjabi", nativeName: "ਪੰਜਾਬੀ", dir: "ltr", script: "gurmukhi", confidence: 0.98 };
    if (/[\u0a80-\u0aff]/.test(sample)) return { language: "Gujarati", nativeName: "ગુજરાતી", dir: "ltr", script: "gujarati", confidence: 0.98 };
    if (/[\u0b80-\u0bff]/.test(sample)) return { language: "Tamil", nativeName: "தமிழ்", dir: "ltr", script: "tamil", confidence: 0.98 };
    if (/[\u0c00-\u0c7f]/.test(sample)) return { language: "Telugu", nativeName: "తెలుగు", dir: "ltr", script: "telugu", confidence: 0.98 };
    if (/[\u0c80-\u0cff]/.test(sample)) return { language: "Kannada", nativeName: "ಕನ್ನಡ", dir: "ltr", script: "kannada", confidence: 0.98 };
    if (/[\u0d00-\u0d7f]/.test(sample)) return { language: "Malayalam", nativeName: "മലയാളം", dir: "ltr", script: "malayalam", confidence: 0.98 };
    if (/[\u0e00-\u0e7f]/.test(sample)) return { language: "Thai", nativeName: "ไทย", dir: "ltr", script: "thai", confidence: 0.98 };
    if (/[\u0600-\u06ff\u0750-\u077f]/.test(sample)) {
      if (/[ٹڈڑںےھہ]/.test(sample)) return { language: "Urdu", nativeName: "اردو", dir: "rtl", script: "arabic", confidence: 0.96 };
      if (/[گپچژ]/.test(sample)) return { language: "Persian", nativeName: "فارسی", dir: "rtl", script: "arabic", confidence: 0.95 };
      return { language: "Arabic", nativeName: "العربية", dir: "rtl", script: "arabic", confidence: 0.97 };
    }
    if (/[\u0590-\u05ff]/.test(sample)) return { language: "Hebrew", nativeName: "עברית", dir: "rtl", script: "hebrew", confidence: 0.98 };
    if (/[\u0400-\u04ff]/.test(sample)) {
      const isUk = /[іїєґІЇЄҐ]/.test(sample);
      return isUk
        ? { language: "Ukrainian", nativeName: "Українська", dir: "ltr", script: "cyrillic", confidence: 0.97 }
        : { language: "Russian", nativeName: "Русский", dir: "ltr", script: "cyrillic", confidence: 0.96 };
    }
    if (/[\u0370-\u03ff]/.test(sample)) return { language: "Greek", nativeName: "Ελληνικά", dir: "ltr", script: "greek", confidence: 0.98 };

    // Latin-script stopwords & diacritics
    const tokens = (sample.toLowerCase().match(/[a-z\u00c0-\u024f]+/g) || []);
    if (tokens.length === 0) return { language: "English", nativeName: "English", dir: "ltr", script: "latin", confidence: 0.5 };

    const markers = {
      Hinglish: ["kya", "hai", "hain", "kaise", "samjhao", "samajh", "batao", "mujhe", "kaam", "karta", "hota", "karo", "karna", "nahi", "aur", "mein", "yeh", "woh", "isko", "kitna", "kyun", "agar", "toh", "sikhao", "padhao", "dikhao", "banao", "matlab", "bhai", "thoda"],
      Spanish: ["el", "la", "los", "las", "que", "por", "para", "con", "una", "como", "cómo", "qué", "explica", "muestra", "funciona", "quiero", "entender", "aprender", "hola", "gracias"],
      French: ["le", "la", "les", "des", "une", "est", "pour", "avec", "dans", "comment", "explique", "montre", "fonctionne", "bonjour", "merci", "comprendre"],
      German: ["der", "die", "das", "ein", "eine", "und", "ist", "mit", "für", "wie", "was", "warum", "erkläre", "zeige", "funktioniert", "bitte", "hallo", "danke"],
      Portuguese: ["uma", "por", "para", "com", "como", "explique", "mostre", "funciona", "não", "muito", "quero", "entender", "olá", "obrigado"],
      Italian: ["gli", "del", "della", "che", "come", "cosa", "spiega", "mostra", "funziona", "non", "questo", "voglio", "capire", "ciao", "grazie"],
      Turkish: ["bir", "için", "ile", "nasıl", "nedir", "neden", "anlat", "göster", "çalışır", "değil", "merhaba", "teşekkür"],
      Indonesian: ["dan", "yang", "dari", "untuk", "dengan", "ini", "bagaimana", "mengapa", "jelaskan", "tunjukkan", "bekerja", "tidak", "saya", "belajar"],
    };
    const nativeMap = {
      Hinglish: "Hinglish", Spanish: "Español", French: "Français", German: "Deutsch",
      Portuguese: "Português", Italian: "Italiano", Turkish: "Türkçe", Indonesian: "Indonesia",
    };

    let bestLang = "English";
    let bestScore = 0;
    const tokenSet = new Set(tokens);
    Object.entries(markers).forEach(([lang, words]) => {
      let score = 0;
      const set = new Set(words);
      tokens.forEach((t) => { if (set.has(t)) score += 1.2; });
      set.forEach((w) => { if (tokenSet.has(w)) score += 0.8; });
      if (score > bestScore) {
        bestScore = score;
        bestLang = lang;
      }
    });

    if (/[ăâđêôơưạảấầẩẫậẹẻẽếềểễệịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/i.test(sample)) {
      return { language: "Vietnamese", nativeName: "Tiếng Việt", dir: "ltr", script: "latin", confidence: 0.94 };
    }
    if (/[ğışĞİŞ]/.test(sample)) { bestScore = Math.max(bestScore, 3.2); bestLang = "Turkish"; }
    if (/[ąćęłńśźżĄĆĘŁŃÓŚŹŻ]/.test(sample)) return { language: "Polish", nativeName: "Polski", dir: "ltr", script: "latin", confidence: 0.92 };
    if (/ß/.test(sample)) { bestScore = Math.max(bestScore, 3.2); bestLang = "German"; }
    if (/[ñ¿¡Ñ]/.test(sample)) { bestScore = Math.max(bestScore, 3.2); bestLang = "Spanish"; }

    if ((bestLang === "Hinglish" && bestScore >= 2.0) || bestScore >= 3.0 || (bestScore >= 2.4 && tokens.length <= 5)) {
      return {
        language: bestLang,
        nativeName: nativeMap[bestLang] || bestLang,
        dir: "ltr",
        script: "latin",
        confidence: Math.min(0.95, 0.6 + bestScore * 0.06),
      };
    }
    return { language: "English", nativeName: "English", dir: "ltr", script: "latin", confidence: 0.7 };
  }

  function resolveEffectiveLanguage(text, explicitLanguage) {
    const prefs = getPrefs();
    const chosen = explicitLanguage || prefs.language || "Auto";
    const detected = detectLanguageLocal(text);
    if (isAutoLang(chosen)) return detected.language;
    if (chosen.toLowerCase() === "english" && detected.script !== "latin" && detected.confidence >= 0.9) {
      return detected.language;
    }
    return chosen;
  }

  async function detectLanguageRemote(text) {
    return apiJson("/api/detect-language", {
      method: "POST",
      body: JSON.stringify({ text: String(text || "") }),
    });
  }

  function applyDirection(el, langOrDir) {
    if (!el) return;
    if (langOrDir === "rtl" || RTL_LANG_NAMES.has(String(langOrDir || "").toLowerCase())) {
      el.setAttribute("dir", "rtl");
    } else {
      el.setAttribute("dir", "ltr");
    }
  }

  async function clarifyTopic(topic, language = "Auto") {
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 3800) : null;
    try {
      return await apiJson("/api/clarify", {
        method: "POST",
        body: JSON.stringify({ topic, language }),
        signal: controller ? controller.signal : undefined,
      });
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  function showClarificationModal(clarifyData, onPick) {
    const existing = document.getElementById("jantra-clarify-backdrop");
    if (existing) existing.remove();

    const backdrop = document.createElement("div");
    backdrop.id = "jantra-clarify-backdrop";
    backdrop.className = "jantra-clarify-backdrop";
    backdrop.setAttribute("role", "dialog");
    backdrop.setAttribute("aria-modal", "true");
    backdrop.setAttribute("aria-label", "Clarify your search topic");

    const dialog = document.createElement("div");
    dialog.className = "jantra-clarify-dialog";

    const head = document.createElement("div");
    head.className = "jantra-clarify-head";

    const badge = document.createElement("span");
    badge.className = "jantra-clarify-badge";
    badge.textContent = "Quick Question";

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "jantra-clarify-close";
    closeBtn.setAttribute("aria-label", "Close");
    closeBtn.textContent = "×";

    head.appendChild(badge);
    head.appendChild(closeBtn);

    const question = document.createElement("h2");
    question.className = "jantra-clarify-question";
    question.textContent = clarifyData.question || `Which meaning of "${clarifyData.original_topic}" would you like to explore?`;

    const sub = document.createElement("p");
    sub.className = "jantra-clarify-sub";
    sub.textContent = `You searched: "${clarifyData.original_topic}" — pick the exact focus so jantra.AI builds the right 3D lab.`;

    const optionsWrap = document.createElement("div");
    optionsWrap.className = "jantra-clarify-options";

    let closed = false;
    function close() {
      if (closed) return;
      closed = true;
      document.removeEventListener("keydown", onKey);
      backdrop.remove();
    }
    function onKey(e) {
      if (e.key === "Escape") close();
    }
    document.addEventListener("keydown", onKey);
    closeBtn.addEventListener("click", close);
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) close();
    });

    (clarifyData.options || []).forEach((opt) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "jantra-clarify-option";

      const dom = document.createElement("span");
      dom.className = "jantra-clarify-domain";
      dom.textContent = opt.domain || "STEM";

      const title = document.createElement("span");
      title.className = "jantra-clarify-opt-title";
      title.textContent = opt.label || opt.refined_topic;

      const desc = document.createElement("span");
      desc.className = "jantra-clarify-opt-desc";
      desc.textContent = opt.description || "";

      btn.appendChild(dom);
      btn.appendChild(title);
      if (opt.description) btn.appendChild(desc);

      btn.addEventListener("click", () => {
        close();
        onPick(opt.refined_topic || opt.label);
      });
      optionsWrap.appendChild(btn);
    });

    const customForm = document.createElement("form");
    customForm.className = "jantra-clarify-custom";
    const customInput = document.createElement("input");
    customInput.type = "text";
    customInput.placeholder = "Or type a specific focus (e.g. 'with numerical example')...";
    const customBtn = document.createElement("button");
    customBtn.type = "submit";
    customBtn.textContent = "Build";
    customForm.appendChild(customInput);
    customForm.appendChild(customBtn);
    customForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const extra = customInput.value.trim();
      if (!extra) return;
      close();
      onPick(`${clarifyData.original_topic} — ${extra}`);
    });

    const skipBtn = document.createElement("button");
    skipBtn.type = "button";
    skipBtn.className = "jantra-clarify-skip";
    skipBtn.textContent = "Continue with original search";
    skipBtn.addEventListener("click", () => {
      close();
      onPick(clarifyData.original_topic);
    });

    dialog.appendChild(head);
    dialog.appendChild(question);
    dialog.appendChild(sub);
    dialog.appendChild(optionsWrap);
    dialog.appendChild(customForm);
    dialog.appendChild(skipBtn);
    backdrop.appendChild(dialog);
    document.body.appendChild(backdrop);
    const firstOpt = optionsWrap.querySelector("button");
    if (firstOpt) firstOpt.focus();
  }

  async function launchTopicSession(topic, difficulty, language, triggerEl, opts = {}) {
    const prefs = getPrefs();
    const finalTopic = (topic || "").trim() || "How does a PID controller stabilize a drone?";
    const finalDiff = (difficulty || prefs.difficulty || "beginner").toLowerCase();
    const finalLang = resolveEffectiveLanguage(finalTopic, language || prefs.language || "Auto");

    if (triggerEl && triggerEl.dataset.jantraBusy === "1") return;

    // Ask a quick clarifying question if the search term is ambiguous across domains (e.g. "transformer")
    if (!opts.skipClarify) {
      try {
        if (triggerEl) {
          triggerEl.dataset.jantraBusy = "1";
          triggerEl.style.opacity = "0.75";
        }
        const clarifyRes = await clarifyTopic(finalTopic, finalLang);
        if (triggerEl) {
          delete triggerEl.dataset.jantraBusy;
          triggerEl.style.opacity = "";
        }
        if (clarifyRes && clarifyRes.needs_clarification && Array.isArray(clarifyRes.options) && clarifyRes.options.length >= 2) {
          showClarificationModal(clarifyRes, (chosenTopic) => {
            launchTopicSession(chosenTopic, finalDiff, finalLang, triggerEl, { skipClarify: true });
          });
          return;
        }
      } catch {
        if (triggerEl) {
          delete triggerEl.dataset.jantraBusy;
          triggerEl.style.opacity = "";
        }
      }
    }

    if (triggerEl) {
      triggerEl.dataset.jantraBusy = "1";
      triggerEl.style.opacity = "0.7";
      triggerEl.style.pointerEvents = "none";
    }
    try {
      const res = await createPendingSession(finalTopic, finalDiff, finalLang);
      sessionStorage.setItem("jantra_active_session_id", res.session_id);
      sessionStorage.setItem("jantra_pending_topic", finalTopic);
      window.location.href = `${ROUTE_MAP["loading-generation/LoadingGeneration.html"]}?session_id=${encodeURIComponent(res.session_id)}&topic=${encodeURIComponent(finalTopic)}`;
    } catch (err) {
      showToast(err.message, true);
      if (triggerEl) {
        delete triggerEl.dataset.jantraBusy;
        triggerEl.style.opacity = "";
        triggerEl.style.pointerEvents = "";
      }
    }
  }

  window.JantraClient = {
    clarifyTopic,
    generateLearningExperience,
    createPendingSession,
    streamGeneration,
    sendTelemetry,
    getTutorResponse,
    applyMutation,
    reportRuntimeError,
    listSessions,
    deleteSession,
    getPrefs,
    savePrefs,
    launchTopicSession,
    detectLanguageLocal,
    detectLanguageRemote,
    resolveEffectiveLanguage,
  };

  // --- Sandboxed Iframe Builder (Strict Isolation + Allowlisted Mutations) ---

  function buildSandboxSrcdoc(sessionId, generatedApp, sandboxCsp) {
    const origin = window.location.origin;
    let csp =
      sandboxCsp ||
      `default-src 'none'; script-src 'unsafe-inline' ${origin}; style-src 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data: https:; connect-src 'none';`;
    // Strip frame-ancestors when delivered via <meta> (browsers ignore it and log a noisy warning)
    csp = csp.replace(/frame-ancestors\s+[^;]+;?\s*/gi, "").trim();
    // Always permit local vendor scripts (Three.js, OrbitControls, Chart.js, GSAP) from parent origin
    if (origin && !csp.includes(origin)) {
      if (csp.includes("script-src 'unsafe-inline'")) {
        csp = csp.replace("script-src 'unsafe-inline'", `script-src 'unsafe-inline' ${origin}`);
      } else {
        csp = `script-src 'unsafe-inline' ${origin}; ` + csp;
      }
    }
    const vendorBase = `${origin}/static/vendor`;
    const safeSessionId = JSON.stringify(sessionId);
    const parentOrigin = JSON.stringify(origin);

    const runtimeBridge = `
      (function () {
        const SESSION_ID = ${safeSessionId};
        const TARGET_ORIGIN = ${parentOrigin};

        window.emitTelemetry = function (parameter, value, simulationState) {
          window.parent.postMessage({
            source: "jantra-sandbox",
            type: "LAB_STATE",
            session_id: SESSION_ID,
            event_id: "evt_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7),
            payload: {
              parameter: String(parameter || "interaction"),
              value: value,
              simulation_state: simulationState || {}
            }
          }, TARGET_ORIGIN);
        };

        window.addEventListener("error", function (event) {
          window.parent.postMessage({
            source: "jantra-sandbox",
            type: "RUNTIME_ERROR",
            session_id: SESSION_ID,
            payload: {
              error_message: event.message || "Runtime error inside generated app",
              stack_trace: (event.error && event.error.stack) ? String(event.error.stack) : ""
            }
          }, TARGET_ORIGIN);
        });

        window.addEventListener("unhandledrejection", function (event) {
          window.parent.postMessage({
            source: "jantra-sandbox",
            type: "RUNTIME_ERROR",
            session_id: SESSION_ID,
            payload: {
              error_message: String(event.reason || "Unhandled promise rejection"),
              stack_trace: ""
            }
          }, TARGET_ORIGIN);
        });

        // Allowlisted UI Mutation Handler (no eval, no raw HTML injection)
        window.addEventListener("message", function (event) {
          if (event.source !== window.parent) return;
          const msg = event.data;
          if (!msg || msg.type !== "UI_MUTATION" || msg.session_id !== SESSION_ID) return;

          const root = document.getElementById(msg.target) || document.getElementById("simulation-workspace") || document.body;
          const card = document.createElement("div");
          card.setAttribute("data-mutation-id", msg.mutation_id);
          card.style.cssText = "margin-top:12px;padding:12px 14px;border-radius:10px;border:1px solid #4dabff;background:#001a40;color:#ffffff;font-family:system-ui,sans-serif;transition:opacity 0.2s ease;";

          const badge = document.createElement("div");
          badge.style.cssText = "font-size:11px;color:#4dabff;font-weight:700;margin-bottom:4px;letter-spacing:0.04em;";
          badge.textContent = "LIVE AI MUTATION · " + msg.action;
          card.appendChild(badge);

          const title = document.createElement("div");
          title.style.cssText = "font-size:14px;font-weight:600;margin-bottom:4px;";
          title.textContent = (msg.payload && (msg.payload.title || msg.payload.label || msg.payload.equation)) || msg.reason;
          card.appendChild(title);

          const desc = document.createElement("div");
          desc.style.cssText = "font-size:12px;color:#cbd5e1;line-height:1.45;";
          desc.textContent = (msg.payload && msg.payload.description) || msg.reason;
          card.appendChild(desc);

          if (msg.action === "ADD_SLIDER" && msg.payload && msg.payload.parameter) {
            const valRow = document.createElement("div");
            valRow.style.cssText = "margin-top:8px;font-size:12px;color:#80bfff;font-family:monospace;";
            const initial = Number(msg.payload.value ?? 1);
            valRow.textContent = msg.payload.parameter + " = " + initial;
            card.appendChild(valRow);

            const slider = document.createElement("input");
            slider.type = "range";
            slider.min = String(msg.payload.min ?? 0);
            slider.max = String(msg.payload.max ?? 10);
            slider.step = String(msg.payload.step ?? 0.1);
            slider.value = String(initial);
            slider.style.cssText = "width:100%;margin-top:6px;accent-color:#4dabff;";
            slider.addEventListener("input", function (e) {
              const v = Number(e.target.value);
              valRow.textContent = msg.payload.parameter + " = " + v;
              window.emitTelemetry(msg.payload.parameter, v, { [msg.payload.parameter]: v });
            });
            card.appendChild(slider);
          }

          root.appendChild(card);
        });

        // Automatic fallback telemetry bridge so EVERY slider/control updates parent workspace live
        const autoBound = new WeakSet();
        function bindAutoTelemetry() {
          const allInputs = document.querySelectorAll('input[type="range"], input[type="number"], input[type="checkbox"], select');
          allInputs.forEach(function (inp) {
            if (autoBound.has(inp)) return;
            autoBound.add(inp);
            const evName = (inp.type === "checkbox" || inp.tagName.toLowerCase() === "select") ? "change" : "input";
            inp.addEventListener(evName, function () {
              const stateObj = {};
              document.querySelectorAll('input[type="range"], input[type="number"], input[type="checkbox"], select').forEach(function (el) {
                const key = el.id || el.name;
                if (!key) return;
                stateObj[key] = el.type === "checkbox" ? el.checked : (el.type === "range" || el.type === "number" ? Number(el.value) : el.value);
              });
              const pName = inp.id || inp.name || "parameter";
              const pVal = inp.type === "checkbox" ? inp.checked : (inp.type === "range" || inp.type === "number" ? Number(inp.value) : inp.value);
              window.emitTelemetry(pName, pVal, stateObj);
            });
          });
        }
        if (document.readyState === "loading") {
          document.addEventListener("DOMContentLoaded", function () { setTimeout(bindAutoTelemetry, 120); });
        } else {
          setTimeout(bindAutoTelemetry, 120);
        }
      })();
    `;

    const jantra3DBridge = `
      (function () {
        function hexToRgb(hex) {
          if (!hex || typeof hex !== "string") return null;
          let h = hex.trim();
          if (h.startsWith("#")) h = h.slice(1);
          if (h.length === 3) h = h[0]+h[0]+h[1]+h[1]+h[2]+h[2];
          if (h.length !== 6) return null;
          const n = parseInt(h, 16);
          if (Number.isNaN(n)) return null;
          return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
        }
        function shadeHex(color, factor, alpha) {
          const rgb = hexToRgb(color);
          if (!rgb) return color;
          const r = Math.max(0, Math.min(255, Math.round(rgb[0] * factor)));
          const g = Math.max(0, Math.min(255, Math.round(rgb[1] * factor)));
          const b = Math.max(0, Math.min(255, Math.round(rgb[2] * factor)));
          return alpha !== undefined ? "rgba(" + r + "," + g + "," + b + "," + alpha + ")" : "rgb(" + r + "," + g + "," + b + ")";
        }
        function withAlpha(color, alpha) {
          const rgb = hexToRgb(color);
          return rgb ? "rgba(" + rgb[0] + "," + rgb[1] + "," + rgb[2] + "," + alpha + ")" : color;
        }
        const KEY_LIGHT = [-0.48, 0.78, 0.40];
        const FILL_LIGHT = [0.62, 0.32, -0.71];
        function createScene(canvas, opts) {
          const o = opts || {};
          const ctx = canvas.getContext("2d", { alpha: false });
          const s = {
            yaw: o.yaw !== undefined ? o.yaw : -0.68,
            pitch: o.pitch !== undefined ? o.pitch : 0.40,
            targetYaw: o.yaw !== undefined ? o.yaw : -0.68,
            targetPitch: o.pitch !== undefined ? o.pitch : 0.40,
            distance: o.distance !== undefined ? o.distance : 12,
            targetDistance: o.distance !== undefined ? o.distance : 12,
            fov: o.fov !== undefined ? o.fov : 480,
            target: o.target || [0, 1.2, 0],
            dragging: false, lx: 0, ly: 0, w: 560, h: 320,
            autoRotate: Boolean(o.autoRotate),
            dirtySize: true, bgGrad: null, horizonGrad: null, bgKey: ""
          };
          const dust = [];
          for (let i = 0; i < 26; i++) {
            const a = (i * 2.39996) % (Math.PI * 2);
            const rad = 0.08 + ((i * 0.37) % 0.88);
            dust.push({ u: 0.5 + Math.cos(a) * rad * 0.52, v: 0.06 + ((i * 0.19) % 0.52), r: 0.7 + (i % 3) * 0.45, op: 0.08 + (i % 4) * 0.04 });
          }
          function applySize(width, height) {
            const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
            const w = Math.max(240, Math.round(width || 560));
            const h = Math.max(200, Math.round(height || 300));
            const pw = Math.round(w * dpr), ph = Math.round(h * dpr);
            if (canvas.width !== pw || canvas.height !== ph || s.w !== w || s.h !== h) {
              canvas.width = pw; canvas.height = ph; s.w = w; s.h = h;
              s.bgGrad = null; s.horizonGrad = null;
            }
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            s.dirtySize = false;
          }
          function resize() {
            if (!s.dirtySize && s.w > 0 && s.h > 0) return;
            const rect = canvas.getBoundingClientRect();
            applySize(rect.width || canvas.clientWidth || 560, rect.height || canvas.clientHeight || 300);
          }
          if (typeof ResizeObserver !== "undefined") {
            new ResizeObserver(function (entries) {
              const e = entries[0]; if (!e) return;
              if (e.contentRect.width > 10 && e.contentRect.height > 10) applySize(e.contentRect.width, e.contentRect.height);
            }).observe(canvas);
          }
          if (!canvas.dataset.jantraOrbit) {
            canvas.dataset.jantraOrbit = "1";
            canvas.style.cursor = "grab";
            canvas.addEventListener("pointerdown", function (e) {
              s.dragging = true; s.lx = e.clientX; s.ly = e.clientY; s.autoRotate = false;
              canvas.style.cursor = "grabbing";
              try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
            });
            canvas.addEventListener("pointermove", function (e) {
              if (!s.dragging) return;
              s.targetYaw += (e.clientX - s.lx) * 0.0085;
              s.targetPitch = Math.max(0.06, Math.min(1.44, s.targetPitch + (e.clientY - s.ly) * 0.0075));
              s.lx = e.clientX; s.ly = e.clientY;
            });
            const end = function () { s.dragging = false; canvas.style.cursor = "grab"; };
            canvas.addEventListener("pointerup", end);
            canvas.addEventListener("pointercancel", end);
            canvas.addEventListener("wheel", function (e) {
              e.preventDefault();
              s.targetDistance = Math.max(4.5, Math.min(28, s.targetDistance + e.deltaY * 0.01));
            }, { passive: false });
          }
          function project(x, y, z) {
            const tx = x - s.target[0], ty = y - s.target[1], tz = z - s.target[2];
            const cy = Math.cos(s.yaw), sy = Math.sin(s.yaw);
            const rx = tx * cy - tz * sy, rz0 = tx * sy + tz * cy;
            const cp = Math.cos(s.pitch), sp = Math.sin(s.pitch);
            const ry = ty * cp - rz0 * sp, rz = ty * sp + rz0 * cp + s.distance;
            if (rz <= 0.35) return { x: 0, y: 0, z: rz, scale: 0, visible: false };
            const scale = s.fov / rz;
            return { x: s.w * 0.5 + rx * scale, y: s.h * 0.5 - ry * scale, z: rz, scale: scale, visible: true };
          }
          function clear(top, bot) {
            resize();
            if (s.autoRotate && !s.dragging) s.targetYaw += 0.0028;
            const ease = s.dragging ? 0.36 : 0.16;
            s.yaw += (s.targetYaw - s.yaw) * ease;
            s.pitch += (s.targetPitch - s.pitch) * ease;
            s.distance += (s.targetDistance - s.distance) * ease;
            const key = (top || "") + "_" + (bot || "") + "_" + s.w + "_" + s.h;
            if (!s.bgGrad || s.bgKey !== key) {
              s.bgKey = key;
              const g = ctx.createRadialGradient(s.w * 0.46, s.h * 0.18, 12, s.w * 0.5, s.h * 0.55, Math.max(s.w, s.h) * 0.85);
              g.addColorStop(0, top || "#07254d"); g.addColorStop(0.45, "#031126"); g.addColorStop(1, bot || "#01050d");
              s.bgGrad = g;
              const hg = ctx.createRadialGradient(s.w * 0.5, s.h * 0.66, 8, s.w * 0.5, s.h * 0.66, s.w * 0.55);
              hg.addColorStop(0, "rgba(77,171,255,0.13)"); hg.addColorStop(0.6, "rgba(16,185,129,0.03)"); hg.addColorStop(1, "rgba(0,0,0,0)");
              s.horizonGrad = hg;
            }
            ctx.fillStyle = s.bgGrad; ctx.fillRect(0, 0, s.w, s.h);
            ctx.fillStyle = s.horizonGrad; ctx.fillRect(0, 0, s.w, s.h);
            ctx.fillStyle = "rgba(186,224,255,0.9)";
            for (let i = 0; i < dust.length; i++) {
              const d = dust[i]; ctx.globalAlpha = d.op;
              ctx.beginPath(); ctx.arc(d.u * s.w, d.v * s.h, d.r, 0, Math.PI * 2); ctx.fill();
            }
            ctx.globalAlpha = 1;
          }
          function drawLine3D(a, b, color, width, glow) {
            const p1 = project(a[0], a[1], a[2]), p2 = project(b[0], b[1], b[2]);
            if (!p1.visible || !p2.visible) return;
            const w = width || 1.5;
            ctx.lineCap = "round";
            if (glow && glow > 0) {
              ctx.strokeStyle = withAlpha(color || "#4dabff", Math.min(0.28, 0.09 + glow * 0.012));
              ctx.lineWidth = w + Math.min(9, glow * 0.55);
              ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
            }
            ctx.strokeStyle = color || "#4dabff"; ctx.lineWidth = w;
            ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
          }
          function drawGrid(size, step, y, color) {
            const h = (size || 10) * 0.5, st = step || 1, yy = y || 0;
            const rgb = hexToRgb(color) || [77, 171, 255];
            const corners = [project(-h, yy, -h), project(h, yy, -h), project(h, yy, h), project(-h, yy, h)];
            if (corners.every(function (c) { return c.visible; })) {
              const fg = ctx.createRadialGradient(s.w * 0.5, s.h * 0.62, 10, s.w * 0.5, s.h * 0.62, s.w * 0.58);
              fg.addColorStop(0, "rgba(18,52,98,0.22)"); fg.addColorStop(1, "rgba(2,10,24,0)");
              ctx.fillStyle = fg; ctx.beginPath(); ctx.moveTo(corners[0].x, corners[0].y);
              for (let i = 1; i < 4; i++) ctx.lineTo(corners[i].x, corners[i].y);
              ctx.closePath(); ctx.fill();
            }
            for (let i = -h; i <= h; i += st) {
              const fade = 1 - Math.min(1, Math.abs(i) / (h + 0.001));
              const isMajor = Math.abs(i % (st * 2)) < 0.001, isCenter = Math.abs(i) < 0.001;
              const alpha = isCenter ? 0.30 : (isMajor ? 0.19 : 0.10) * (0.42 + fade * 0.58);
              const lc = "rgba(" + rgb[0] + "," + rgb[1] + "," + rgb[2] + "," + alpha.toFixed(3) + ")";
              drawLine3D([i, yy, -h], [i, yy, h], lc, isCenter ? 1.4 : 1, 0);
              drawLine3D([-h, yy, i], [h, yy, i], lc, isCenter ? 1.4 : 1, 0);
            }
          }
          function drawShadow(pos, radius, height) {
            const sp = project(pos[0], pos[1] || 0, pos[2]); if (!sp.visible) return;
            const h = Math.max(0, height || 0);
            const fade = Math.max(0.28, 1 - h * 0.09);
            const op = Math.max(0.08, 0.52 * fade);
            const rx = Math.max(3, (radius || 0.35) * sp.scale * (1.2 + h * 0.06));
            const ry = Math.max(1.8, rx * (0.28 + Math.sin(s.pitch) * 0.38));
            ctx.save(); ctx.translate(sp.x, sp.y); ctx.scale(1, ry / rx);
            const sg = ctx.createRadialGradient(0, 0, rx * 0.08, 0, 0, rx);
            sg.addColorStop(0, "rgba(0,0,0," + op.toFixed(3) + ")");
            sg.addColorStop(0.55, "rgba(0,0,0," + (op * 0.42).toFixed(3) + ")");
            sg.addColorStop(1, "rgba(0,0,0,0)");
            ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(0, 0, rx, 0, Math.PI * 2); ctx.fill(); ctx.restore();
          }
          function drawRing(center, radius, color, oR) {
            const op = oR || {}, segs = op.segments || 30, tiltX = op.tiltX || 0, tiltZ = op.tiltZ || 0, pts = [];
            for (let i = 0; i <= segs; i++) {
              const a = (i / segs) * Math.PI * 2;
              const p = project(center[0] + Math.cos(a) * radius, center[1] + Math.sin(a) * radius * tiltX + Math.cos(a) * radius * tiltZ, center[2] + Math.sin(a) * radius);
              if (!p.visible) return; pts.push(p);
            }
            ctx.save(); ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y);
            for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
            ctx.closePath();
            if (op.fill) { ctx.fillStyle = op.fill; ctx.fill(); }
            if (op.dash) ctx.setLineDash(op.dash);
            if (op.glow) { ctx.strokeStyle = withAlpha(color || "#4dabff", 0.22); ctx.lineWidth = (op.width || 1.6) + 5; ctx.stroke(); }
            ctx.strokeStyle = color || "#4dabff"; ctx.lineWidth = op.width || 1.6; ctx.stroke(); ctx.restore();
          }
          function drawCylinder(a, b, radius, color, oC) {
            const op = oC || {};
            const p1 = project(a[0], a[1], a[2]), p2 = project(b[0], b[1], b[2]);
            if (!p1.visible || !p2.visible) return;
            const dx = p2.x - p1.x, dy = p2.y - p1.y, len = Math.hypot(dx, dy); if (len < 0.5) return;
            const nx = -dy / len, ny = dx / len, w = Math.max(1.5, (radius || 0.08) * (p1.scale + p2.scale));
            const base = color || "#94a3b8";
            ctx.save();
            const lg = ctx.createLinearGradient(p1.x - nx * w * 0.5, p1.y - ny * w * 0.5, p1.x + nx * w * 0.5, p1.y + ny * w * 0.5);
            lg.addColorStop(0, shadeHex(base, 0.42)); lg.addColorStop(0.32, shadeHex(base, 1.38)); lg.addColorStop(0.55, base); lg.addColorStop(1, shadeHex(base, 0.32));
            if (op.glow) { ctx.strokeStyle = withAlpha(base, 0.20); ctx.lineWidth = w + 6; ctx.lineCap = "round"; ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke(); }
            ctx.strokeStyle = lg; ctx.lineWidth = w; ctx.lineCap = "round"; ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke(); ctx.restore();
          }
          function drawTrail(points, color, width) {
            if (!Array.isArray(points) || points.length < 2) return;
            const base = color || "#4dabff", maxW = width || 3.2;
            ctx.lineCap = "round";
            for (let i = 1; i < points.length; i++) {
              const t = i / (points.length - 1);
              const p1 = project(points[i-1][0], points[i-1][1], points[i-1][2]);
              const p2 = project(points[i][0], points[i][1], points[i][2]);
              if (!p1.visible || !p2.visible) continue;
              ctx.strokeStyle = withAlpha(base, (t * t * 0.65).toFixed(3));
              ctx.lineWidth = Math.max(0.8, maxW * t);
              ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
            }
          }
          function drawLabel(pos, text, color) {
            const p = project(pos[0], pos[1], pos[2]); if (!p.visible) return;
            const txt = String(text);
            ctx.save(); ctx.font = "600 10.5px ui-monospace, monospace";
            const pw = ctx.measureText(txt).width + 10, ph = 16;
            ctx.fillStyle = "rgba(1,10,24,0.72)";
            ctx.beginPath();
            if (ctx.roundRect) ctx.roundRect(p.x - pw * 0.5, p.y - ph * 0.5, pw, ph, 5);
            else ctx.rect(p.x - pw * 0.5, p.y - ph * 0.5, pw, ph);
            ctx.fill();
            ctx.strokeStyle = withAlpha(color || "#80bfff", 0.35); ctx.lineWidth = 0.8; ctx.stroke();
            ctx.fillStyle = color || "#fff"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
            ctx.fillText(txt, p.x, p.y + 0.5); ctx.restore();
          }
          function drawAxes(len) {
            const L = len || 3.5;
            drawArrow3D([0,0,0],[L,0,0],"#ff4d6d","X");
            drawArrow3D([0,0,0],[0,L,0],"#10b981","Y");
            drawArrow3D([0,0,0],[0,0,L],"#4dabff","Z");
          }
          function drawSphere(pos, radius, color, oS) {
            const op = oS || {}; const p = project(pos[0], pos[1], pos[2]); if (!p.visible) return;
            const r = Math.max(2, (radius || 0.35) * p.scale);
            const base = color || "#4dabff";
            if (op.shadow) drawShadow([pos[0], op.shadowY || 0, pos[2]], (radius || 0.35) * 1.15, pos[1] - (op.shadowY || 0));
            if (op.glow) {
              const glowR = r * (typeof op.glow === "number" ? Math.min(2.6, 1.35 + op.glow * 0.06) : 2.1);
              const hg = ctx.createRadialGradient(p.x, p.y, r * 0.65, p.x, p.y, glowR);
              hg.addColorStop(0, withAlpha(base, 0.36)); hg.addColorStop(1, "rgba(0,0,0,0)");
              ctx.fillStyle = hg; ctx.beginPath(); ctx.arc(p.x, p.y, glowR, 0, Math.PI * 2); ctx.fill();
            }
            const g = ctx.createRadialGradient(p.x - r * 0.36, p.y - r * 0.38, r * 0.04, p.x, p.y, r);
            if (op.metallic) {
              g.addColorStop(0, "#ffffff"); g.addColorStop(0.18, shadeHex(base, 1.48)); g.addColorStop(0.48, base);
              g.addColorStop(0.78, shadeHex(base, 0.28)); g.addColorStop(1, shadeHex(base, 0.58));
            } else {
              g.addColorStop(0, "#f8fbff"); g.addColorStop(0.24, shadeHex(base, 1.25)); g.addColorStop(0.62, base); g.addColorStop(1, shadeHex(base, 0.24));
            }
            ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
            if (r >= 6) {
              ctx.save(); ctx.fillStyle = "rgba(255,255,255,0.68)";
              ctx.beginPath(); ctx.ellipse(p.x - r * 0.32, p.y - r * 0.34, r * 0.22, r * 0.13, -0.58, 0, Math.PI * 2); ctx.fill();
              ctx.strokeStyle = op.rim || "rgba(147,210,255,0.52)"; ctx.lineWidth = Math.max(0.8, r * 0.055);
              ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.94, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke(); ctx.restore();
            }
          }
          function drawPoly(pts, fill, stroke, lw) {
            const pr = pts.map(function (pt) { return project(pt[0], pt[1], pt[2]); });
            if (pr.some(function (p) { return !p.visible; })) return;
            ctx.beginPath(); ctx.moveTo(pr[0].x, pr[0].y);
            for (let i = 1; i < pr.length; i++) ctx.lineTo(pr[i].x, pr[i].y);
            ctx.closePath();
            if (fill) { ctx.fillStyle = fill; ctx.fill(); }
            if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 1; ctx.stroke(); }
          }
          function drawBox(center, size, colors) {
            const cx = center[0], cy = center[1], cz = center[2];
            const hx = size[0]*0.5, hy = size[1]*0.5, hz = size[2]*0.5;
            const c = colors || {};
            if (c.shadow) drawShadow([cx, c.shadowY || 0, cz], Math.max(hx, hz) * 1.45, Math.max(0, cy - hy - (c.shadowY || 0)));
            const v = [[cx-hx,cy-hy,cz-hz],[cx+hx,cy-hy,cz-hz],[cx+hx,cy+hy,cz-hz],[cx-hx,cy+hy,cz-hz],[cx-hx,cy-hy,cz+hz],[cx+hx,cy-hy,cz+hz],[cx+hx,cy+hy,cz+hz],[cx-hx,cy+hy,cz+hz]];
            const pv = v.map(function (pt) { return project(pt[0], pt[1], pt[2]); });
            if (pv.some(function (p) { return !p.visible; })) return;
            const base = c.color || c.top || "#4dabff";
            const faces = [
              { idx: [0,1,2,3], n: [0,0,-1], override: c.back },
              { idx: [4,5,6,7], n: [0,0,1], override: c.front },
              { idx: [0,3,7,4], n: [-1,0,0], override: c.left },
              { idx: [1,2,6,5], n: [1,0,0], override: c.right },
              { idx: [3,2,6,7], n: [0,1,0], override: c.top },
              { idx: [0,4,5,1], n: [0,-1,0], override: c.bottom }
            ];
            faces.forEach(function (f) {
              f.depth = f.idx.reduce(function (a, i) { return a + pv[i].z; }, 0) * 0.25;
              const key = Math.max(0, f.n[0]*KEY_LIGHT[0] + f.n[1]*KEY_LIGHT[1] + f.n[2]*KEY_LIGHT[2]);
              const fill = Math.max(0, f.n[0]*FILL_LIGHT[0] + f.n[1]*FILL_LIGHT[1] + f.n[2]*FILL_LIGHT[2]);
              f.light = 0.34 + key * 0.68 + fill * 0.22;
            });
            faces.sort(function (a, b) { return b.depth - a.depth; });
            const stroke = c.stroke || "rgba(210,235,255,0.24)";
            faces.forEach(function (f) {
              const p0 = pv[f.idx[0]], p1 = pv[f.idx[1]], p2 = pv[f.idx[2]], p3 = pv[f.idx[3]];
              const fg = ctx.createLinearGradient(p0.x, p0.y, p2.x, p2.y);
              fg.addColorStop(0, f.override ? shadeHex(f.override, 1.16) : shadeHex(base, f.light * 1.14));
              fg.addColorStop(1, f.override ? shadeHex(f.override, 0.78) : shadeHex(base, f.light * 0.76));
              ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.lineTo(p3.x, p3.y); ctx.closePath();
              ctx.fillStyle = fg; ctx.fill();
              ctx.strokeStyle = stroke; ctx.lineWidth = c.lineWidth || 0.9; ctx.stroke();
            });
          }
          function drawArrow3D(from, to, color, label) {
            const p1 = project(from[0], from[1], from[2]), p2 = project(to[0], to[1], to[2]);
            if (!p1.visible || !p2.visible) return;
            const col = color || "#10b981";
            drawLine3D(from, to, col, 2.3, 6);
            const dx = p2.x - p1.x, dy = p2.y - p1.y, len = Math.hypot(dx, dy);
            if (len >= 4) {
              const ux = dx / len, uy = dy / len, hl = Math.min(13, Math.max(7, len * 0.28)), hw = hl * 0.48;
              ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(p2.x, p2.y);
              ctx.lineTo(p2.x - ux * hl - uy * hw, p2.y - uy * hl + ux * hw);
              ctx.lineTo(p2.x - ux * hl + uy * hw, p2.y - uy * hl - ux * hw);
              ctx.closePath(); ctx.fill();
            }
            if (label) drawLabel([to[0], to[1] + 0.34, to[2]], label, col);
          }
          resize();
          return { ctx, state: s, resize, project, clear, drawGrid, drawAxes, drawLine3D, drawShadow, drawRing, drawCylinder, drawTrail, drawSphere, drawPoly, drawBox, drawArrow3D, drawLabel };
        }
        window.Jantra3D = { createScene: createScene };
      })();
    `;

    const jantraVisualEnhancer = `
      (function () {
        function createPlaceholderSvg(label) {
          const safe = String(label || "Visual diagram").replace(/[<>&"]/g, "");
          const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 320">' +
            '<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">' +
            '<stop offset="0%" stop-color="#07254d"/><stop offset="100%" stop-color="#020a18"/></linearGradient></defs>' +
            '<rect width="640" height="320" rx="16" fill="url(#bg)" stroke="#4dabff" stroke-opacity="0.35" stroke-width="2"/>' +
            '<circle cx="320" cy="138" r="34" fill="none" stroke="#4dabff" stroke-width="2.5" stroke-dasharray="6 4"/>' +
            '<path d="M300 148 L314 132 L326 144 L336 130 L346 148 Z" fill="#4dabff" fill-opacity="0.5"/>' +
            '<text x="320" y="206" text-anchor="middle" fill="#cbd5e1" font-family="system-ui,sans-serif" font-size="16" font-weight="600">' + safe + '</text>' +
            '<text x="320" y="230" text-anchor="middle" fill="#64748b" font-family="system-ui,sans-serif" font-size="12">Offline diagram placeholder</text>' +
            '</svg>';
          return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
        }

        function openLightbox(sourceEl) {
          let modal = document.getElementById("jantra-img-lightbox");
          if (modal) modal.remove();
          modal = document.createElement("div");
          modal.id = "jantra-img-lightbox";
          modal.style.cssText = "position:fixed;inset:0;z-index:99999;background:rgba(0,6,18,0.92);backdrop-filter:blur(8px);display:flex;align-items:center;justify-content:center;padding:24px;cursor:zoom-out;";
          const close = function () { modal.remove(); };
          modal.addEventListener("click", close);

          if (sourceEl.tagName.toLowerCase() === "img") {
            const big = document.createElement("img");
            big.src = sourceEl.currentSrc || sourceEl.src;
            big.alt = sourceEl.alt || "";
            big.style.cssText = "max-width:94vw;max-height:90vh;object-fit:contain;border-radius:12px;box-shadow:0 24px 60px rgba(0,0,0,0.85);cursor:default;";
            big.addEventListener("click", function (e) { e.stopPropagation(); });
            modal.appendChild(big);
          } else if (sourceEl.tagName.toLowerCase() === "svg") {
            const clone = sourceEl.cloneNode(true);
            clone.style.cssText = "width:min(90vw,900px);max-height:88vh;height:auto;background:#001026;padding:18px;border-radius:14px;border:1px solid rgba(77,171,255,0.45);box-shadow:0 24px 60px rgba(0,0,0,0.85);cursor:default;";
            clone.addEventListener("click", function (e) { e.stopPropagation(); });
            modal.appendChild(clone);
          }

          const hint = document.createElement("div");
          hint.textContent = "Click anywhere or press Esc to close";
          hint.style.cssText = "position:fixed;bottom:16px;left:50%;transform:translateX(-50%);color:#cbd5e1;font-size:12px;font-family:system-ui,sans-serif;background:rgba(0,16,38,0.85);padding:6px 12px;border-radius:999px;border:1px solid rgba(77,171,255,0.3);";
          modal.appendChild(hint);
          document.body.appendChild(modal);
        }

        function enhanceMedia() {
          document.querySelectorAll("img").forEach(function (img) {
            if (img.dataset.jantraVis === "1") return;
            img.dataset.jantraVis = "1";
            img.decoding = "async";
            img.setAttribute("referrerpolicy", "no-referrer");
            img.addEventListener("error", function () {
              if (img.dataset.jantraFallback === "1") return;
              img.dataset.jantraFallback = "1";
              img.src = createPlaceholderSvg(img.alt || "Simulation Diagram");
            });
            img.addEventListener("click", function () { openLightbox(img); });
          });
          document.querySelectorAll("svg").forEach(function (svg) {
            if (svg.dataset.jantraVis === "1") return;
            const rect = svg.getBoundingClientRect ? svg.getBoundingClientRect() : { width: 0, height: 0 };
            if ((rect.width && rect.width < 90) && (rect.height && rect.height < 90)) return;
            svg.dataset.jantraVis = "1";
            svg.addEventListener("click", function () { openLightbox(svg); });
          });
        }

        document.addEventListener("keydown", function (e) {
          if (e.key === "Escape") {
            const m = document.getElementById("jantra-img-lightbox");
            if (m) m.remove();
          }
        });

        if (document.readyState === "loading") {
          document.addEventListener("DOMContentLoaded", enhanceMedia);
        } else {
          enhanceMedia();
        }
        setTimeout(enhanceMedia, 350);
      })();
    `;

    const jantraKitBridge = `
      (function () {
        function createThreeStudio(container, opts) {
          const o = opts || {};
          let targetEl = typeof container === "string" ? document.querySelector(container) : container;
          if (!targetEl || !window.THREE) return null;

          // BUGFIX: If caller passes a <canvas>, wrap/replace it with a <div> so WebGL never nests canvas-in-canvas!
          let existingCanvas = null;
          if (targetEl.tagName && targetEl.tagName.toLowerCase() === "canvas") {
            existingCanvas = targetEl;
            const host = document.createElement("div");
            host.className = existingCanvas.className || "";
            if (existingCanvas.parentElement) {
              existingCanvas.parentElement.insertBefore(host, existingCanvas);
              host.appendChild(existingCanvas);
            }
            targetEl = host;
          }

          const height = Math.max(240, Number(o.height || 360));
          if (!targetEl.style.height && !targetEl.style.minHeight) {
            targetEl.style.minHeight = height + "px";
          }
          targetEl.style.position = targetEl.style.position || "relative";
          targetEl.style.overflow = "hidden";
          targetEl.style.borderRadius = targetEl.style.borderRadius || "12px";

          const w = Math.max(280, targetEl.clientWidth || 640);
          const h = Math.max(height, targetEl.clientHeight || height);

          const scene = new THREE.Scene();
          scene.background = new THREE.Color(o.background !== undefined ? o.background : 0x030c1a);
          if (o.fog !== false) {
            scene.fog = new THREE.FogExp2(o.fogColor !== undefined ? o.fogColor : 0x030c1a, o.fogDensity !== undefined ? o.fogDensity : 0.024);
          }

          const camera = new THREE.PerspectiveCamera(o.fov || 46, w / h, 0.1, 220);
          const camPos = o.cameraPos || [7.2, 5.0, 8.2];
          camera.position.set(camPos[0], camPos[1], camPos[2]);

          const rendererOpts = {
            antialias: true,
            powerPreference: "high-performance",
            alpha: false
          };
          if (existingCanvas) rendererOpts.canvas = existingCanvas;
          let renderer;
          try {
            renderer = new THREE.WebGLRenderer(rendererOpts);
          } catch (err) {
            try {
              renderer = new THREE.WebGLRenderer(existingCanvas ? { canvas: existingCanvas, antialias: false } : { antialias: false });
            } catch (err2) {
              const fallbackMsg = document.createElement("div");
              fallbackMsg.style.cssText = "display:flex;align-items:center;justify-content:center;height:" + height + "px;color:#ffb3c1;background:#001026;border:1px solid #ff4d6d;border-radius:10px;padding:16px;text-align:center;font-size:13px;";
              fallbackMsg.textContent = "WebGL 3D context unavailable in this browser. Enable hardware acceleration or try Chrome/Edge.";
              targetEl.innerHTML = "";
              targetEl.appendChild(fallbackMsg);
              return null;
            }
          }
          renderer.domElement.addEventListener("webglcontextlost", function (ev) {
            ev.preventDefault();
          }, false);
          renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
          renderer.setSize(w, h, false);
          renderer.domElement.style.width = "100%";
          renderer.domElement.style.height = height + "px";
          renderer.domElement.style.display = "block";
          renderer.shadowMap.enabled = true;
          renderer.shadowMap.type = THREE.PCFSoftShadowMap;
          if (THREE.ACESFilmicToneMapping !== undefined) {
            renderer.toneMapping = THREE.ACESFilmicToneMapping;
            renderer.toneMappingExposure = o.exposure !== undefined ? o.exposure : 0.96;
          }
          if (THREE.sRGBEncoding !== undefined) {
            renderer.outputEncoding = THREE.sRGBEncoding;
          }
          if (!existingCanvas) {
            targetEl.innerHTML = "";
            targetEl.appendChild(renderer.domElement);
          }
          const orbitHint = document.createElement("div");
          orbitHint.textContent = "Drag to orbit · Scroll to zoom";
          orbitHint.style.cssText = "position:absolute;bottom:8px;right:10px;pointer-events:none;font-size:10.5px;font-family:ui-monospace,monospace;color:rgba(186,230,253,0.78);background:rgba(0,12,28,0.68);border:1px solid rgba(77,171,255,0.28);padding:2px 8px;border-radius:999px;";
          targetEl.appendChild(orbitHint);

          // Rich High-Contrast 3-Point Studio Lighting Rig (prevents washed-out pastel colors)
          const hemi = new THREE.HemisphereLight(0x88c0ff, 0x050b16, 0.44);
          hemi.position.set(0, 18, 0);
          scene.add(hemi);

          const keyLight = new THREE.DirectionalLight(0xfff5e8, 1.18);
          keyLight.position.set(7, 13, 8);
          keyLight.castShadow = true;
          keyLight.shadow.mapSize.width = 2048;
          keyLight.shadow.mapSize.height = 2048;
          keyLight.shadow.camera.near = 1;
          keyLight.shadow.camera.far = 45;
          const d = 12;
          keyLight.shadow.camera.left = -d;
          keyLight.shadow.camera.right = d;
          keyLight.shadow.camera.top = d;
          keyLight.shadow.camera.bottom = -d;
          keyLight.shadow.bias = -0.0005;
          scene.add(keyLight);

          const rimLight = new THREE.DirectionalLight(0x3b82f6, 0.72);
          rimLight.position.set(-10, 6, -9);
          scene.add(rimLight);

          const accentLight = new THREE.PointLight(0xff4d6d, 0.35, 24, 2);
          accentLight.position.set(-4, 4, 6);
          scene.add(accentLight);

          // Dark Obsidian Studio Floor + Subtle Crisp Grid
          let floor = null;
          let grid = null;
          if (o.floor !== false) {
            const floorGeo = new THREE.PlaneGeometry(72, 72);
            const floorMat = new THREE.MeshStandardMaterial({
              color: 0x040d1a,
              metalness: 0.22,
              roughness: 0.80
            });
            floor = new THREE.Mesh(floorGeo, floorMat);
            floor.rotation.x = -Math.PI / 2;
            floor.position.y = 0;
            floor.receiveShadow = true;
            floor.userData.jantraEnv = true;
            scene.add(floor);

            grid = new THREE.GridHelper(26, 26, 0x2f6fb8, 0x0c213b);
            grid.position.y = 0.008;
            grid.userData.jantraEnv = true;
            if (Array.isArray(grid.material)) {
              grid.material.forEach(function (m) { m.transparent = true; m.opacity = 0.38; });
            } else if (grid.material) {
              grid.material.transparent = true;
              grid.material.opacity = 0.38;
            }
            scene.add(grid);
          }

          // Smooth Damped OrbitControls
          let controls = null;
          const tgt = o.target || [0, 1.1, 0];
          if (THREE.OrbitControls) {
            controls = new THREE.OrbitControls(camera, renderer.domElement);
            controls.enableDamping = true;
            controls.dampingFactor = 0.07;
            controls.maxPolarAngle = Math.PI * 0.495;
            controls.minDistance = 2.0;
            controls.maxDistance = 42;
            controls.target.set(tgt[0], tgt[1], tgt[2]);
            controls.update();
          } else {
            camera.lookAt(tgt[0], tgt[1], tgt[2]);
          }

          function handleResize() {
            const nw = Math.max(240, targetEl.clientWidth || w);
            const nh = Math.max(height, Number(o.height || height));
            camera.aspect = nw / nh;
            camera.updateProjectionMatrix();
            renderer.setSize(nw, nh, false);
          }
          let ro = null;
          if (typeof ResizeObserver !== "undefined") {
            ro = new ResizeObserver(handleResize);
            ro.observe(targetEl);
          } else {
            window.addEventListener("resize", handleResize);
          }

          function focusCamera(pos, lookTarget, duration) {
            const dur = duration !== undefined ? duration : 0.9;
            if (window.gsap) {
              gsap.to(camera.position, {
                x: pos[0], y: pos[1], z: pos[2],
                duration: dur, ease: "power3.inOut"
              });
              if (controls && lookTarget) {
                gsap.to(controls.target, {
                  x: lookTarget[0], y: lookTarget[1], z: lookTarget[2],
                  duration: dur, ease: "power3.inOut",
                  onUpdate: function () { controls.update(); }
                });
              }
            } else {
              camera.position.set(pos[0], pos[1], pos[2]);
              if (controls && lookTarget) {
                controls.target.set(lookTarget[0], lookTarget[1], lookTarget[2]);
                controls.update();
              }
            }
          }

          function createVectorArrow(origin, dir, length, color) {
            const vDir = new THREE.Vector3(dir[0], dir[1], dir[2]).normalize();
            const vOrig = new THREE.Vector3(origin[0], origin[1], origin[2]);
            return new THREE.ArrowHelper(vDir, vOrig, length || 1.5, color !== undefined ? color : 0x10b981, 0.28, 0.16);
          }

          function addLabel(text, pos, color, optsL) {
            const ol = optsL || {};
            const c = document.createElement("canvas");
            const cx = c.getContext("2d");
            const label = String(text || "");
            const fontSize = ol.fontSize || 28;
            cx.font = "700 " + fontSize + "px system-ui, -apple-system, sans-serif";
            const tw = Math.ceil(cx.measureText(label).width);
            c.width = Math.max(120, tw + 44);
            c.height = fontSize + 28;
            cx.font = "700 " + fontSize + "px system-ui, -apple-system, sans-serif";
            cx.fillStyle = "rgba(0, 16, 38, 0.84)";
            cx.beginPath();
            if (cx.roundRect) cx.roundRect(2, 2, c.width - 4, c.height - 4, 14);
            else cx.rect(2, 2, c.width - 4, c.height - 4);
            cx.fill();
            cx.strokeStyle = color || "#4dabff";
            cx.lineWidth = 3;
            cx.stroke();
            cx.fillStyle = color || "#ffffff";
            cx.textAlign = "center";
            cx.textBaseline = "middle";
            cx.fillText(label, c.width * 0.5, c.height * 0.52);

            const tex = new THREE.CanvasTexture(c);
            const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
            const sprite = new THREE.Sprite(mat);
            const scaleFactor = ol.scale || 0.011;
            sprite.scale.set(c.width * scaleFactor, c.height * scaleFactor, 1);
            if (pos) sprite.position.set(pos[0], pos[1], pos[2]);
            sprite.renderOrder = 20;
            scene.add(sprite);
            sprite.updateLabel = function (newText, newColor) {
              const nt = String(newText || "");
              cx.clearRect(0, 0, c.width, c.height);
              cx.fillStyle = "rgba(0, 16, 38, 0.84)";
              cx.beginPath();
              if (cx.roundRect) cx.roundRect(2, 2, c.width - 4, c.height - 4, 14);
              else cx.rect(2, 2, c.width - 4, c.height - 4);
              cx.fill();
              cx.strokeStyle = newColor || color || "#4dabff";
              cx.lineWidth = 3;
              cx.stroke();
              cx.fillStyle = newColor || color || "#ffffff";
              cx.textAlign = "center";
              cx.textBaseline = "middle";
              cx.fillText(nt, c.width * 0.5, c.height * 0.52);
              tex.needsUpdate = true;
            };
            return sprite;
          }

          let rafId = 0;
          let running = true;
          let lastTs = performance.now();
          let elapsed = 0;
          let userTick = null;

          function renderFrame() {
            if (controls) controls.update();
            renderer.render(scene, camera);
          }

          function loop(ts) {
            if (!running) return;
            rafId = requestAnimationFrame(loop);
            if (document.hidden) return;
            const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
            lastTs = ts;
            elapsed += dt;
            if (typeof userTick === "function") {
              try { userTick(dt, elapsed); } catch (err) { console.error(err); }
            }
            renderFrame();
          }

          let floorSeated = false;
          function autoSeatFloor() {
            if (floorSeated || !floor) return;
            floorSeated = true;
            try {
              const box = new THREE.Box3();
              let found = false;
              scene.updateMatrixWorld(true);
              scene.children.forEach(function (obj) {
                if (obj.userData && obj.userData.jantraEnv) return;
                if (obj.isLight || obj.isCamera || obj.isSprite) return;
                const ob = new THREE.Box3().setFromObject(obj);
                if (!ob.isEmpty() && isFinite(ob.min.y)) {
                  box.union(ob);
                  found = true;
                }
              });
              if (found && box.min.y < -0.02) {
                const targetY = Math.max(-8, box.min.y - 0.04);
                floor.position.y = targetY;
                if (grid) grid.position.y = targetY + 0.008;
              }
            } catch (_) {}
          }

          // AUTO-START immediately so 3D scenes ALWAYS render even if generated code forgets studio.start()!
          setTimeout(function () { autoSeatFloor(); renderFrame(); }, 0);
          rafId = requestAnimationFrame(loop);

          function start(onTick) {
            if (typeof onTick === "function") userTick = onTick;
            if (!running) {
              running = true;
              lastTs = performance.now();
              rafId = requestAnimationFrame(loop);
            }
          }

          function dispose() {
            running = false;
            if (rafId) cancelAnimationFrame(rafId);
            if (ro) ro.disconnect();
            if (controls) controls.dispose();
            renderer.dispose();
          }

          const studioObj = {
            scene: scene, camera: camera, renderer: renderer, controls: controls,
            floor: floor, keyLight: keyLight, rimLight: rimLight, accentLight: accentLight,
            start: start, render: renderFrame, focusCamera: focusCamera, createVectorArrow: createVectorArrow,
            addLabel: addLabel, resize: handleResize, dispose: dispose
          };
          window.__jantraLastStudio = studioObj;
          return studioObj;
        }

        function createLiveChart(canvas, config) {
          const el = typeof canvas === "string" ? document.querySelector(canvas) : canvas;
          if (!el || !window.Chart) return null;
          // Ensure bare <canvas> sits inside a fixed-height relative box so Chart.js never collapses to 0px or stretches infinitely!
          if (el.parentElement && (!el.parentElement.style.height || el.parentElement.id === "simulation-workspace")) {
            const chartWrap = document.createElement("div");
            chartWrap.style.cssText = "position:relative;width:100%;height:220px;margin-top:12px;padding:10px;border-radius:12px;border:1px solid rgba(77,171,255,0.22);background:#001026;";
            el.parentElement.insertBefore(chartWrap, el);
            chartWrap.appendChild(el);
          }
          const cfg = config || {};
          const opts = Object.assign({ responsive: true, maintainAspectRatio: false }, cfg.options || {});
          if (!opts.plugins) opts.plugins = {};
          if (!opts.plugins.legend) {
            opts.plugins.legend = { labels: { color: "#cbd5e1", font: { size: 11 } } };
          }
          if (!opts.scales && cfg.type !== "doughnut" && cfg.type !== "pie" && cfg.type !== "radar") {
            opts.scales = {
              x: { ticks: { color: "#94a3b8", font: { size: 10 } }, grid: { color: "rgba(77,171,255,0.12)" } },
              y: { ticks: { color: "#94a3b8", font: { size: 10 } }, grid: { color: "rgba(77,171,255,0.12)" } }
            };
          }
          return new Chart(el, Object.assign({}, cfg, { options: opts }));
        }

        function animateEntrance(selector, opts) {
          if (!window.gsap) return null;
          const o = opts || {};
          const els = document.querySelectorAll(selector || ".card, .ctrl, .stat-card, figure");
          if (!els.length) return null;
          return gsap.from(els, {
            y: o.y !== undefined ? o.y : 14,
            opacity: 0,
            duration: o.duration || 0.55,
            stagger: o.stagger || 0.06,
            ease: o.ease || "power3.out",
            clearProps: "transform"
          });
        }

        function tweenValue(targetObj, prop, toValue, duration, onUpdate) {
          if (!window.gsap) {
            targetObj[prop] = toValue;
            if (onUpdate) onUpdate();
            return null;
          }
          const vars = { duration: duration || 0.45, ease: "power2.out" };
          vars[prop] = toValue;
          if (onUpdate) vars.onUpdate = onUpdate;
          return gsap.to(targetObj, vars);
        }

        function getScene() {
          if (window.__jantraLastStudio) return window.__jantraLastStudio.scene;
          const fallback = document.getElementById("three-container") || document.getElementById("simulation-workspace") || document.body;
          const s = createThreeStudio(fallback, { height: 320 });
          return s ? s.scene : null;
        }

        window.JantraKit = {
          createThreeStudio: createThreeStudio,
          createLiveChart: createLiveChart,
          animateEntrance: animateEntrance,
          tweenValue: tweenValue,
          getScene: getScene
        };
      })();
    `;

    return `<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="${csp.replace(/"/g, "&quot;")}">
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; padding: 16px; background: #00050d; color: #ffffff; font-family: system-ui, -apple-system, sans-serif; line-height: 1.5; }
    canvas { max-width: 100%; width: 100%; display: block; border-radius: 10px; touch-action: none; box-shadow: 0 10px 28px -12px rgba(0,0,0,0.7); }
    img { max-width: 100%; height: auto; display: block; border-radius: 10px; object-fit: contain; cursor: zoom-in; background: rgba(0,16,38,0.5); box-shadow: 0 8px 24px -10px rgba(0,0,0,0.65); transition: transform 160ms ease, opacity 180ms ease; }
    img:hover { transform: scale(1.01); }
    svg { max-width: 100%; height: auto; display: block; shape-rendering: geometricPrecision; text-rendering: geometricPrecision; cursor: zoom-in; }
    figure { margin: 12px 0; padding: 12px; border-radius: 12px; border: 1px solid rgba(77,171,255,0.28); background: #001026; }
    figcaption { margin-top: 8px; font-size: 12px; color: #94a3b8; text-align: center; }
    input[type="range"] { accent-color: #4dabff; cursor: pointer; }
    button { cursor: pointer; }
    ${generatedApp.css || ""}
  </style>
</head>
<body>
  ${generatedApp.html || '<div id="simulation-workspace"></div>'}
  <script src="${vendorBase}/three.min.js"></script>
  <script src="${vendorBase}/OrbitControls.js"></script>
  <script src="${vendorBase}/chart.umd.min.js"></script>
  <script src="${vendorBase}/gsap.min.js"></script>
  <script>${jantraKitBridge}</script>
  <script>${jantra3DBridge}</script>
  <script>${runtimeBridge}</script>
  <script>${generatedApp.javascript || ""}</script>
  <script>${jantraVisualEnhancer}</script>
</body>
</html>`;
  }

  // --- Shared Helpers ---

  function initGlobalSearchRedirect() {
    if (window.location.pathname.includes("synapse_discover_learning_topics")) return;
    if (window.location.pathname.includes("synapse_my_learning_sessions")) return;
    document.querySelectorAll('input[type="search"]').forEach((input) => {
      input.addEventListener("keydown", (e) => {
        if (e.key !== "Enter") return;
        const q = (input.value || "").trim();
        if (!q) return;
        e.preventDefault();
        window.location.href = `${ROUTE_MAP["my-sessions/MyLearningSessions.html"]}?q=${encodeURIComponent(q)}`;
      });
    });
  }

  // --- Page Hooks ---

  function initLandingPage() {
    const heroInput = document.getElementById("hero-topic-input");
    if (!heroInput) return;

    const generateLinks = Array.from(document.querySelectorAll("a[href]")).filter((a) => {
      const h = a.getAttribute("href") || "";
      return h.includes("synapse_ai_generation_stages") || h.includes("LoadingGeneration");
    });

    function launchGeneration(e) {
      if (e) e.preventDefault();
      launchTopicSession(heroInput.value, null, null, e && e.currentTarget);
    }

    generateLinks.forEach((a) => a.addEventListener("click", launchGeneration));
    const form = heroInput.closest("form");
    if (form) form.addEventListener("submit", launchGeneration);
    heroInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        launchTopicSession(heroInput.value);
      }
    });

    // Connect PID preview sliders to backend telemetry & simulation
    const kpEl = document.getElementById("slider-kp");
    const kiEl = document.getElementById("slider-ki");
    const kdEl = document.getElementById("slider-kd");
    if (!kpEl || !kiEl || !kdEl) return;

    let previewSessionId = null;
    let debounceTimer = null;
    let latestPayload = null;

    async function ensurePreviewSession() {
      if (previewSessionId) return previewSessionId;
      const created = await createPendingSession("PID Controller Preview Demonstration", "beginner", "English");
      previewSessionId = created.session_id;
      return previewSessionId;
    }

    function schedulePidSync(paramName, value) {
      latestPayload = {
        parameter: paramName,
        value: Number(value),
        simulation_state: {
          Kp: Number(kpEl.value),
          Ki: Number(kiEl.value),
          Kd: Number(kdEl.value),
        },
        request_tutor_reasoning: true,
      };
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(async () => {
        const payloadToSend = latestPayload;
        if (!payloadToSend) return;
        try {
          const sid = await ensurePreviewSession();
          const telemetryRes = await sendTelemetry(sid, "LAB_STATE", payloadToSend);
          const pid = telemetryRes.computed_outputs && telemetryRes.computed_outputs.pid;
          const statusEl = document.getElementById("preview-tutor-status");
          const telemetryEl = document.getElementById("preview-telemetry");
          if (pid && statusEl) {
            statusEl.textContent = `Preview Mode (Backend Simulation) · Overshoot ${pid.overshoot_pct}%`;
          }
          if (pid && telemetryEl) {
            telemetryEl.textContent = `Kp=${payloadToSend.simulation_state.Kp.toFixed(2)} | Peak=${pid.peak_output} | Overshoot=${pid.overshoot_pct}% | SSE=${pid.steady_state_error}`;
          }
          if (telemetryRes.tutor_feedback && statusEl) {
            statusEl.textContent = `Preview Tutor: ${telemetryRes.tutor_feedback.observation}`;
          }
        } catch {}
      }, 350);
    }

    kpEl.addEventListener("input", (e) => schedulePidSync("Kp", e.target.value));
    kiEl.addEventListener("input", (e) => schedulePidSync("Ki", e.target.value));
    kdEl.addEventListener("input", (e) => schedulePidSync("Kd", e.target.value));
  }

  function initPromptPage() {
    const promptTextarea = document.getElementById("prompt-textarea") || document.getElementById("dash-prompt");
    if (!promptTextarea) return;

    const prefs = getPrefs();
    // Apply saved preferences to prompt-page pill buttons if present
    document.querySelectorAll('[data-group="lang"]').forEach((btn) => {
      if (btn.textContent.trim().toLowerCase() === (prefs.language || "english").toLowerCase()) {
        btn.click();
      }
    });
    document.querySelectorAll('[data-group="diff"]').forEach((btn) => {
      if (btn.textContent.trim().toLowerCase() === (prefs.difficulty || "beginner").toLowerCase()) {
        btn.click();
      }
    });

    const triggerLinks = Array.from(document.querySelectorAll("a[href]")).filter((a) => {
      const h = a.getAttribute("href") || "";
      return h.includes("synapse_ai_generation_stages") || h.includes("LoadingGeneration");
    });

    function startFromPrompt(e) {
      if (e) e.preventDefault();
      const topic = (promptTextarea.value || "").trim() || "Explain how binary search works";
      const activeLangBtn = document.querySelector('[data-group="lang"][aria-pressed="true"]');
      const activeDiffBtn = document.querySelector('[data-group="diff"][aria-pressed="true"]');
      const uiLang = activeLangBtn ? activeLangBtn.textContent.trim() : prefs.language;
      const language = isAutoLang(prefs.language) ? resolveEffectiveLanguage(topic, "Auto") : resolveEffectiveLanguage(topic, uiLang);
      const difficulty = (activeDiffBtn ? activeDiffBtn.textContent.trim() : prefs.difficulty).toLowerCase();
      launchTopicSession(topic, difficulty, language, e && e.currentTarget);
    }

    triggerLinks.forEach((a) => a.addEventListener("click", startFromPrompt));
    const form = promptTextarea.closest("form");
    if (form) form.addEventListener("submit", startFromPrompt);
    promptTextarea.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        startFromPrompt();
      }
    });
  }

  function initGenerationStagesPage() {
    const statusPill = document.getElementById("gen-status-pill");
    const topicTitle = document.getElementById("gen-topic-title");
    if (!statusPill || !topicTitle) return;

    const params = new URLSearchParams(window.location.search);
    const urlSessionId = params.get("session_id");
    const urlTopic = params.get("topic");
    const storedSessionId = sessionStorage.getItem("jantra_active_session_id");
    const storedTopic = sessionStorage.getItem("jantra_pending_topic");
    const stageItems = Array.from(document.querySelectorAll("#stage-list li"));
    const advanceBtn = document.getElementById("advance-stage-btn");
    const openCta = document.getElementById("open-workspace-cta");
    const streamBadge = document.getElementById("stream-badge");

    function setStageProgress(activeIdx, detailText) {
      stageItems.forEach((li, idx) => {
        const icon = li.querySelector(".stage-icon");
        const title = li.querySelector(".stage-title");
        const sub = li.querySelector(".stage-sub");
        if (!icon || !title) return;
        li.className = "flex items-center gap-gutter-md p-gutter-sm rounded border transition-all duration-200";
        if (idx < activeIdx) {
          li.classList.add("bg-background", "border-outline");
          icon.textContent = "check_circle";
          icon.className = "stage-icon material-symbols-outlined text-success text-title-lg";
          title.className = "stage-title font-title text-title-md text-on-surface";
          if (sub) {
            sub.className = "stage-sub font-mono text-mono-sm text-on-surface-muted";
            if (sub.textContent === "Queued" || sub.textContent === "Synthesizing...") {
              sub.textContent = "Completed";
            }
          }
        } else if (idx === activeIdx) {
          li.classList.add("bg-primary-container", "border-primary");
          icon.textContent = "sync";
          icon.className = "stage-icon material-symbols-outlined text-primary text-title-lg jantra-spin";
          title.className = "stage-title font-title text-title-md text-on-primary-container";
          if (sub) {
            sub.className = "stage-sub font-mono text-mono-sm text-on-primary-container";
            if (detailText) sub.textContent = detailText;
          }
        } else {
          li.classList.add("bg-background", "border-outline");
          icon.textContent = "radio_button_unchecked";
          icon.className = "stage-icon material-symbols-outlined text-on-surface-muted text-title-lg";
          title.className = "stage-title font-title text-title-md text-on-surface-muted";
          if (sub) sub.className = "stage-sub font-mono text-mono-sm text-on-surface-muted";
        }
      });
    }

    function beginStreaming(sessionId, topicLabel) {
      if (topicLabel) topicTitle.textContent = `Building: ${topicLabel}`;
      setStageProgress(0, "Analyzing concept structure...");
      statusPill.textContent = "Connecting to jantra.AI backend...";
      if (streamBadge) streamBadge.textContent = "SSE LIVE";

      streamGeneration(sessionId, {
        status: (d) => {
          setStageProgress(d.stage_index ?? 0, d.message || "Analyzing...");
          statusPill.textContent = d.message || "Analyzing...";
        },
        analysis_complete: (d) => {
          const name = d.topic_name || topicLabel || "Interactive Lab";
          topicTitle.textContent = `Building: ${name}`;
          setStageProgress(1, `Identified ${d.subject || "STEM"} variables & rules`);
          statusPill.textContent = `Topic analyzed (${d.subject || "STEM"})`;
        },
        ui_generation_started: (d) => {
          setStageProgress(2, d.message || "Generating interactive HTML/CSS/JS...");
          statusPill.textContent = "Generating interactive HTML/CSS/JS...";
        },
        ui_chunk: () => {
          setStageProgress(3, "Streaming interactive simulation code...");
          statusPill.textContent = "Streaming simulation markup...";
        },
        validation_complete: (d) => {
          const ok = d.validation && d.validation.valid;
          setStageProgress(4, ok ? "Security & static checks passed" : "Validation warnings detected");
          statusPill.textContent = ok ? "Security & code validation passed" : "Validation warnings detected";
        },
        generation_complete: (d) => {
          setStageProgress(5);
          statusPill.textContent = "WORKSPACE READY";
          if (streamBadge) streamBadge.textContent = "READY";
          if (d && d.generated_app) {
            try {
              sessionStorage.setItem(
                `jantra_handoff_${sessionId}`,
                JSON.stringify({
                  session_id: sessionId,
                  topic: topicLabel || (d.topic_analysis && d.topic_analysis.topic_name) || "",
                  app_version: d.app_version || 1,
                  sandbox_csp: d.sandbox_csp || "",
                  generated_app: d.generated_app,
                  topic_analysis: d.topic_analysis || {},
                  simulation_state: d.generated_app.initial_state || {},
                  telemetry_summary: { total_events: 0, recent_events: [] },
                  tutor_conversation: [],
                  mutation_history: [],
                  repair_history: [],
                })
              );
            } catch {}
          }
          const dest = `${ROUTE_MAP["dynamic-workspace/DynamicLearningWorkspace.html"]}?session_id=${encodeURIComponent(sessionId)}`;
          if (openCta) openCta.setAttribute("href", dest);
          setTimeout(() => {
            window.location.href = dest;
          }, 40);
        },
        error: (d) => {
          const msg = d.detail || "Check LLM API key in backend/.env";
          statusPill.textContent = `Generation failed: ${msg}`;
          if (streamBadge) streamBadge.textContent = "ERROR";
          showToast(msg, true);
          if (advanceBtn) {
            advanceBtn.textContent = "Retry Generation";
            advanceBtn.onclick = () => {
              launchTopicSession(topicLabel || storedTopic || "Interactive STEM Lab");
            };
          }
        },
        onError: () => {
          if (streamBadge && streamBadge.textContent !== "READY") {
            streamBadge.textContent = "DISCONNECTED";
            statusPill.textContent = "Connection lost — click Retry Generation";
            if (advanceBtn) {
              advanceBtn.textContent = "Retry Generation";
              advanceBtn.onclick = () => {
                launchTopicSession(topicLabel || storedTopic || "Interactive STEM Lab");
              };
            }
          }
        },
      });
    }

    // If URL specifies a topic without a matching session_id (e.g. Discover cards), create a session automatically!
    if (urlSessionId) {
      sessionStorage.setItem("jantra_active_session_id", urlSessionId);
      beginStreaming(urlSessionId, urlTopic || storedTopic);
      return;
    }

    if (urlTopic) {
      const prefs = getPrefs();
      topicTitle.textContent = `Building: ${urlTopic}`;
      statusPill.textContent = "Creating learning session...";
      createPendingSession(urlTopic, prefs.difficulty, prefs.language)
        .then((res) => {
          sessionStorage.setItem("jantra_active_session_id", res.session_id);
          sessionStorage.setItem("jantra_pending_topic", urlTopic);
          const nextUrl = `${window.location.pathname}?session_id=${encodeURIComponent(res.session_id)}&topic=${encodeURIComponent(urlTopic)}`;
          window.history.replaceState({}, "", nextUrl);
          beginStreaming(res.session_id, urlTopic);
        })
        .catch((err) => {
          statusPill.textContent = `Failed to start: ${err.message}`;
          showToast(err.message, true);
        });
      return;
    }

    if (storedSessionId) {
      beginStreaming(storedSessionId, storedTopic);
    }
  }

  async function initWorkspacePage() {
    const center = document.getElementById("workspace-center");
    if (!center) return;

    const params = new URLSearchParams(window.location.search);
    const sessionId = params.get("session_id") || sessionStorage.getItem("jantra_active_session_id");
    if (!sessionId) return;

    let sessionData = null;
    try {
      const handoffRaw = sessionStorage.getItem(`jantra_handoff_${sessionId}`);
      if (handoffRaw) {
        sessionData = JSON.parse(handoffRaw);
        sessionStorage.removeItem(`jantra_handoff_${sessionId}`);
      }
    } catch {}
    if (!sessionData || !sessionData.generated_app) {
      try {
        sessionData = await apiJson(`/api/sessions/${encodeURIComponent(sessionId)}`);
      } catch {
        return;
      }
    }
    if (!sessionData || !sessionData.generated_app) return;

    sessionStorage.setItem("jantra_active_session_id", sessionId);

    const app = sessionData.generated_app;
    const analysis = sessionData.topic_analysis || {};
    const appTitle = app.title || analysis.topic_name || sessionData.topic;
    const subjectLabel = analysis.subject_category || "STEM";
    let liveSimState = Object.assign({}, sessionData.simulation_state || {});

    function uniqueStrings(lists) {
      const seen = new Set();
      const out = [];
      lists.forEach((list) => {
        if (!Array.isArray(list)) return;
        list.forEach((item) => {
          const text = String(item || "").trim();
          if (!text) return;
          const key = text.toLowerCase();
          if (seen.has(key)) return;
          seen.add(key);
          out.push(text);
        });
      });
      return out;
    }

    function currentThemeParam() {
      const urlTheme = params.get("theme");
      if (urlTheme === "light" || urlTheme === "dark") return urlTheme;
      return document.documentElement.classList.contains("light-mode") ? "light" : "dark";
    }

    function formatParamValue(v) {
      return typeof v === "number" ? String(Number(v.toFixed(3))) : String(v);
    }

    const tutorTitle = document.getElementById("tutor-topic-title");
    const tutorExp = document.getElementById("tutor-explanation");
    const formulaChip = document.getElementById("exp-formula-chip");
    const misconceptionEl = document.getElementById("exp-misconception");
    const tutorStepsEl = document.getElementById("tutor-steps");
    const tutorFeedbackEl = document.getElementById("tutor-feedback");
    const sandboxUri = document.getElementById("sandbox-uri");
    const telemetryLog = document.getElementById("telemetry-log");
    const aiReasoning = document.getElementById("ai-reasoning");
    const topicTabList = document.querySelector('header [role="tablist"][aria-label="Active simulation topic"]');

    if (tutorTitle) tutorTitle.textContent = appTitle;
    if (tutorExp) tutorExp.textContent = app.explanation || "";
    if (sandboxUri) sandboxUri.textContent = `sandbox://${sessionId}/v${sessionData.app_version}.html`;

    // Replace hardcoded top-bar demo tabs with the active session + recent real sessions
    function renderTopSessionTabs(allSessions) {
      if (!topicTabList) return;
      const theme = currentThemeParam();
      const activeLabel = analysis.topic_name || appTitle || sessionData.topic;
      const tabs = [{ session_id: sessionId, label: activeLabel, active: true }];

      if (Array.isArray(allSessions)) {
        for (const s of allSessions) {
          if (tabs.length >= 3) break;
          if (!s || !s.has_app || s.session_id === sessionId) continue;
          if (String(s.topic || "").trim() === "PID Controller Preview Demonstration") continue;
          tabs.push({
            session_id: s.session_id,
            label: s.topic || s.session_id,
            active: false,
          });
        }
      }

      topicTabList.innerHTML = "";
      tabs.forEach((tab) => {
        const el = document.createElement("a");
        el.href = `${ROUTE_MAP["dynamic-workspace/DynamicLearningWorkspace.html"]}?session_id=${encodeURIComponent(tab.session_id)}&theme=${encodeURIComponent(theme)}`;
        el.setAttribute("role", "tab");
        el.setAttribute("aria-selected", String(tab.active));
        el.title = tab.label;
        el.className = tab.active
          ? "px-gutter-sm py-1 rounded font-label text-label-sm bg-primary-container text-on-primary-container border border-primary whitespace-nowrap shrink-0 max-w-[200px] truncate"
          : "px-gutter-sm py-1 rounded font-label text-label-sm text-on-surface-muted hover:text-on-surface whitespace-nowrap shrink-0 max-w-[180px] truncate";
        el.textContent = tab.label;
        topicTabList.appendChild(el);
      });
    }

    renderTopSessionTabs([]);
    apiJson("/api/sessions?limit=6")
      .then((sessions) => renderTopSessionTabs(sessions))
      .catch(() => {});

    // Populate Key Relationship card (equation chip + mathematical relationships)
    const equations = uniqueStrings([app.equations, analysis.relevant_equations]);
    const relationships = uniqueStrings([analysis.mathematical_relationships]);
    const objectives = uniqueStrings([analysis.learning_objectives, app.learning_objectives]);
    const challenges = uniqueStrings([app.challenges, analysis.suggested_learning_challenges]);
    const steps = uniqueStrings([
      analysis.expected_student_interactions,
      app.expected_interactions,
      analysis.suggested_learning_challenges,
      app.challenges,
      analysis.learning_objectives,
      app.learning_objectives,
    ]);

    if (formulaChip) {
      const shortEq =
        equations.reduce((best, eq) => {
          if (!best) return eq;
          return eq.length < best.length ? eq : best;
        }, "") ||
        subjectLabel ||
        sessionData.topic;
      formulaChip.textContent = shortEq;
      formulaChip.title = equations.join(" | ") || shortEq;
      formulaChip.classList.add("max-w-[60%]", "truncate");
    }
    if (misconceptionEl) {
      const extraEquations = equations.filter((eq) => !formulaChip || eq !== formulaChip.textContent);
      const relationshipText =
        relationships.join(" ") ||
        extraEquations.join(" · ") ||
        objectives[0] ||
        app.explanation ||
        "Adjust the controls to observe how parameters relate in real time.";
      misconceptionEl.textContent = relationshipText;
    }

    // Populate Guided Steps
    if (tutorStepsEl) {
      tutorStepsEl.innerHTML = "";
      const visibleSteps = steps.slice(0, 3);
      if (visibleSteps.length === 0) {
        visibleSteps.push("Adjust the simulation controls to explore the system behavior.");
      }
      visibleSteps.forEach((stepText) => {
        const li = document.createElement("li");
        li.textContent = stepText;
        tutorStepsEl.appendChild(li);
      });
    }

    // Populate initial Live AI Feedback
    if (tutorFeedbackEl) {
      if (challenges.length > 0) {
        tutorFeedbackEl.textContent = `Try this: ${challenges[0]}`;
      } else {
        const paramSummary = Object.entries(liveSimState)
          .slice(0, 4)
          .map(([k, v]) => `${k}=${formatParamValue(v)}`)
          .join(", ");
        tutorFeedbackEl.textContent = paramSummary
          ? `Current state: ${paramSummary}. Adjust a control or ask a question for live coaching.`
          : "Simulation loaded. Adjust a control or ask a question for live coaching.";
      }
    }

    // Populate initial AI Reasoning Summary from session history or active topic metadata
    if (aiReasoning) {
      const assistantTurns = Array.isArray(sessionData.tutor_conversation)
        ? sessionData.tutor_conversation.filter((t) => t && t.role === "assistant" && t.message)
        : [];
      if (assistantTurns.length > 0) {
        aiReasoning.textContent = assistantTurns[assistantTurns.length - 1].message;
      } else {
        const paramSummary = Object.entries(liveSimState)
          .slice(0, 4)
          .map(([k, v]) => `${k}=${formatParamValue(v)}`)
          .join(", ");
        aiReasoning.textContent = paramSummary
          ? `Loaded "${appTitle}" (${subjectLabel}) with ${paramSummary}. Adjust a control or ask a question to begin adaptive reasoning.`
          : `Loaded "${appTitle}" (${subjectLabel}). Interact with the simulation to begin adaptive reasoning.`;
      }
    }

    // Update Self-Repair status footer
    const rightPanel = document.getElementById("workspace-right");
    if (rightPanel) {
      const repairCount = Array.isArray(sessionData.repair_history) ? sessionData.repair_history.length : 0;
      const statusSpan = rightPanel.querySelector(".border-t .text-success");
      if (statusSpan) {
        statusSpan.textContent = repairCount === 0 ? "ARMED (0 faults)" : `REPAIRED (${repairCount} ${repairCount === 1 ? "fault" : "faults"})`;
      }
    }

    // Mount isolated sandboxed iframe (sandbox="allow-scripts", no allow-same-origin)
    const frameContainer = center.querySelector(".bg-surface");
    if (!frameContainer) return;

    let iframe = document.getElementById("jantra-sandbox-iframe");
    if (!iframe) {
      Array.from(frameContainer.children).forEach((child, idx) => {
        if (idx > 0) child.style.display = "none";
      });
      iframe = document.createElement("iframe");
      iframe.id = "jantra-sandbox-iframe";
      iframe.setAttribute("sandbox", "allow-scripts");
      iframe.setAttribute("referrerpolicy", "no-referrer");
      iframe.setAttribute("allow", "fullscreen");
      iframe.style.cssText = "width:100%;min-height:540px;border:0;background:#00050d;flex:1;";
      frameContainer.appendChild(iframe);
    }

    function renderIntoIframe(appObj) {
      iframe.srcdoc = buildSandboxSrcdoc(sessionId, appObj, sessionData.sandbox_csp);
    }
    renderIntoIframe(app);

    function appendTelemetryEntry(msg, timestampStr) {
      if (!telemetryLog) return;
      const line = document.createElement("div");
      line.className = "bg-surface-elevated border border-outline rounded p-gutter-xs font-mono text-mono-sm text-on-surface-muted";
      const ts = timestampStr || new Date().toTimeString().slice(0, 8);
      line.textContent = `[${ts}] ${msg}`;
      telemetryLog.prepend(line);
      while (telemetryLog.children.length > 8) telemetryLog.removeChild(telemetryLog.lastChild);
    }

    function formatTimeFromIso(iso) {
      if (!iso) return "";
      const d = new Date(iso);
      return Number.isNaN(d.getTime()) ? "" : d.toTimeString().slice(0, 8);
    }

    // Replace hardcoded Ohm's Law telemetry log entries with real session history
    if (telemetryLog) {
      telemetryLog.innerHTML = "";
      const recentEvents = (sessionData.telemetry_summary && sessionData.telemetry_summary.recent_events) || [];
      const mutHistory = Array.isArray(sessionData.mutation_history) ? sessionData.mutation_history : [];
      const repHistory = Array.isArray(sessionData.repair_history) ? sessionData.repair_history : [];
      const combined = [];

      recentEvents.forEach((evt) => {
        const p = (evt && evt.payload) || {};
        const label = p.parameter !== undefined ? `${p.parameter} = ${JSON.stringify(p.value)}` : (evt.type || "EVENT");
        combined.push({ ts: evt.timestamp || "", text: label });
      });
      mutHistory.forEach((m) => {
        const action = (m && m.command && m.command.action) || "MUTATION";
        combined.push({ ts: m.applied_at || "", text: `UI_MUTATE: ${action}` });
      });
      repHistory.forEach((r) => {
        combined.push({
          ts: r.timestamp || "",
          text: `SELF_HEAL: attempt ${r.attempt} (${r.repaired ? "repaired" : "skipped"})`,
        });
      });

      if (combined.length === 0) {
        appendTelemetryEntry(`SESSION_READY: ${appTitle} (v${sessionData.app_version})`);
      } else {
        combined
          .sort((a, b) => String(a.ts).localeCompare(String(b.ts)))
          .slice(-8)
          .forEach((item) => appendTelemetryEntry(item.text, formatTimeFromIso(item.ts)));
      }
    }

    const paramsGrid = document.getElementById("tel-k1") ? document.getElementById("tel-k1").parentElement : null;

    function updateTelemetryReadouts(stateObj) {
      if (!stateObj || typeof stateObj !== "object") return;
      const entries = Object.entries(stateObj).slice(0, 6);
      if (paramsGrid) {
        paramsGrid.innerHTML = "";
        entries.forEach(([k, v], i) => {
          const kEl = document.createElement("span");
          kEl.className = "text-on-surface-muted truncate";
          kEl.textContent = `${k}:`;
          const vEl = document.createElement("span");
          vEl.className = i % 2 === 0 ? "text-secondary text-right" : "text-primary text-right";
          vEl.textContent = formatParamValue(v);
          paramsGrid.appendChild(kEl);
          paramsGrid.appendChild(vEl);
        });
        return;
      }
      const keyIds = ["tel-k1", "tel-k2", "tel-k3"];
      const valIds = ["tel-v", "tel-r", "tel-i"];
      entries.slice(0, 3).forEach(([k, v], i) => {
        const kEl = document.getElementById(keyIds[i]);
        const vEl = document.getElementById(valIds[i]);
        if (kEl) kEl.textContent = `${k}:`;
        if (vEl) vEl.textContent = formatParamValue(v);
      });
    }

    updateTelemetryReadouts(liveSimState);

    let telemetryTimer = null;
    let latestEventPayload = null;
    let repairTriggered = false;

    // Override Reset / Replay buttons so they control the live sandbox iframe cleanly
    const resetBtn = center.querySelector('button[onclick*="resetSim"]');
    const replayBtn = center.querySelector('button[onclick*="replaySim"]');
    if (resetBtn) {
      resetBtn.removeAttribute("onclick");
      resetBtn.addEventListener("click", () => {
        repairTriggered = false;
        liveSimState = Object.assign({}, sessionData.generated_app.initial_state || {});
        sessionData.simulation_state = liveSimState;
        updateTelemetryReadouts(liveSimState);
        renderIntoIframe(sessionData.generated_app);
        appendTelemetryEntry("Simulation reset to initial state");
      });
    }
    if (replayBtn) {
      replayBtn.removeAttribute("onclick");
      replayBtn.addEventListener("click", () => {
        renderIntoIframe(sessionData.generated_app);
        appendTelemetryEntry("Simulation replayed");
      });
    }

    // Add a live Mutate UI button in the sandbox header bar
    const headerBar = frameContainer.querySelector(".bg-surface-elevated .flex.items-center.gap-gutter-xs");
    if (headerBar && !document.getElementById("btn-live-mutate")) {
      const mutBtn = document.createElement("button");
      mutBtn.id = "btn-live-mutate";
      mutBtn.type = "button";
      mutBtn.className = "inline-flex items-center gap-1 px-gutter-sm py-1 rounded bg-primary-container border border-primary font-label text-label-sm text-on-primary-container hover:bg-primary hover:text-on-primary transition-colors";
      mutBtn.textContent = "Mutate UI";
      mutBtn.addEventListener("click", async () => {
        mutBtn.disabled = true;
        mutBtn.textContent = "Mutating...";
        try {
          const mutRes = await applyMutation(sessionId, {
            latest_telemetry: liveSimState,
            requested_mutation: {
              action: "INTRODUCE_CHALLENGE",
              reason: "Student requested an interactive challenge to test understanding.",
            },
          });
          if (mutRes.mutation && iframe.contentWindow) {
            iframe.contentWindow.postMessage(mutRes.mutation, "*");
            appendTelemetryEntry(`Live mutation applied: ${mutRes.mutation.action}`);
            showToast("In-place UI mutation applied — state preserved");
          }
        } catch (err) {
          showToast(err.message, true);
        } finally {
          mutBtn.disabled = false;
          mutBtn.textContent = "Mutate UI";
        }
      });
      headerBar.prepend(mutBtn);
    }

    window.addEventListener("message", async (event) => {
      if (event.source !== iframe.contentWindow) return;
      const msg = event.data;
      if (!msg || msg.source !== "jantra-sandbox" || msg.session_id !== sessionId) return;

      if (msg.type === "RUNTIME_ERROR" && !repairTriggered) {
        repairTriggered = true;
        appendTelemetryEntry(`Runtime error reported: ${msg.payload?.error_message || "unknown"}`);
        try {
          const repairRes = await reportRuntimeError(sessionId, {
            error_message: msg.payload?.error_message || "Runtime error",
            stack_trace: msg.payload?.stack_trace || "",
            app_version: sessionData.app_version,
          });
          if (repairRes.repaired && repairRes.generated_app) {
            sessionData.generated_app = repairRes.generated_app;
            sessionData.app_version = repairRes.app_version;
            if (sandboxUri) sandboxUri.textContent = `sandbox://${sessionId}/v${repairRes.app_version}.html`;
            renderIntoIframe(repairRes.generated_app);
            appendTelemetryEntry(`Self-healing succeeded (v${repairRes.app_version})`);
            showToast(`Auto-repaired to v${repairRes.app_version}`);
          }
        } catch (err) {
          appendTelemetryEntry(`Self-healing failed: ${err.message}`);
        }
        return;
      }

      if (msg.type === "LAB_STATE") {
        const incoming = msg.payload || {};
        if (incoming.simulation_state && typeof incoming.simulation_state === "object") {
          Object.assign(liveSimState, incoming.simulation_state);
        }
        if (incoming.parameter !== undefined && incoming.value !== undefined) {
          liveSimState[incoming.parameter] = incoming.value;
        }
        sessionData.simulation_state = Object.assign({}, liveSimState);
        updateTelemetryReadouts(liveSimState);

        latestEventPayload = Object.assign({}, incoming, {
          simulation_state: Object.assign({}, liveSimState),
          request_tutor_reasoning: true,
        });
        clearTimeout(telemetryTimer);
        telemetryTimer = setTimeout(async () => {
          const payload = latestEventPayload;
          if (!payload) return;
          try {
            const res = await sendTelemetry(sessionId, "LAB_STATE", payload);
            if (res.simulation_state) {
              liveSimState = Object.assign(liveSimState, res.simulation_state);
              sessionData.simulation_state = Object.assign({}, liveSimState);
              updateTelemetryReadouts(liveSimState);
            }
            appendTelemetryEntry(`${payload.parameter} = ${JSON.stringify(payload.value)}`);
            if (res.tutor_feedback && aiReasoning) {
              aiReasoning.textContent = `${res.tutor_feedback.observation} ${res.tutor_feedback.recommendation}`;
            }
            if (res.tutor_feedback && tutorFeedbackEl && res.tutor_feedback.recommendation) {
              tutorFeedbackEl.textContent = res.tutor_feedback.recommendation;
            }
            if (res.mutation && iframe.contentWindow) {
              iframe.contentWindow.postMessage(res.mutation, "*");
              appendTelemetryEntry(`Applied UI_MUTATION: ${res.mutation.action}`);
            }
          } catch (err) {
            appendTelemetryEntry(`Telemetry error: ${err.message}`);
          }
        }, 280);
      }
    });

    const tabPairs = [
      ["exp-tab-intuition", "Explain this concept intuitively based on the current simulation state."],
      ["exp-tab-formula", "Explain the underlying mathematical formula and current numerical values."],
      ["exp-tab-realworld", "Give a real-world engineering or scientific application of this simulation."],
    ];
    tabPairs.forEach(([tabId, promptMsg]) => {
      const btn = document.getElementById(tabId);
      if (!btn) return;
      btn.removeAttribute("onclick");
      btn.addEventListener("click", async () => {
        tabPairs.forEach(([otherId]) => {
          const other = document.getElementById(otherId);
          if (!other) return;
          const active = otherId === tabId;
          other.setAttribute("aria-selected", String(active));
          other.className = active
            ? "px-gutter-xs py-1 rounded font-label text-label-sm bg-primary-container text-on-primary-container border border-primary"
            : "px-gutter-xs py-1 rounded font-label text-label-sm text-on-surface-muted hover:text-on-surface";
        });
        const activeLang = getPrefs().language;
        const langToUse = isAutoLang(activeLang) ? (sessionData.language || "English") : activeLang;
        if (tutorExp) tutorExp.classList.add("jantra-loading-text");
        try {
          const tutorRes = await getTutorResponse(sessionId, promptMsg, liveSimState, langToUse);
          if (tutorExp) {
            tutorExp.textContent = tutorRes.explanation;
            applyDirection(tutorExp, tutorRes.text_direction || tutorRes.detected_language);
          }
          if (aiReasoning) {
            aiReasoning.textContent = `${tutorRes.observation} ${tutorRes.recommendation}`;
            applyDirection(aiReasoning, tutorRes.text_direction || tutorRes.detected_language);
          }
        } catch (err) {
          showToast(err.message, true);
        } finally {
          if (tutorExp) tutorExp.classList.remove("jantra-loading-text");
        }
      });
    });

    // Replace hardcoded inline tutor action buttons (Explain Simpler / Give Me a Hint / Challenge Me)
    const actionPrompts = {
      simpler: "Explain this concept in simpler terms using the current simulation state.",
      hint: "Give me a helpful hint about what to try next in this simulation.",
      challenge: "Give me an interactive challenge based on the current simulation state.",
    };
    document.querySelectorAll('button[onclick*="triggerTutorAction"]').forEach((btn) => {
      const rawOnclick = btn.getAttribute("onclick") || "";
      const match = rawOnclick.match(/triggerTutorAction\(['"](\w+)['"]\)/);
      const kind = match ? match[1] : "hint";
      btn.removeAttribute("onclick");
      btn.addEventListener("click", async () => {
        const activeLang = getPrefs().language;
        const langToUse = isAutoLang(activeLang) ? (sessionData.language || "English") : activeLang;
        const promptText = actionPrompts[kind] || actionPrompts.hint;
        if (tutorFeedbackEl) tutorFeedbackEl.classList.add("jantra-loading-text");
        try {
          const tutorRes = await getTutorResponse(sessionId, promptText, liveSimState, langToUse);
          if (tutorFeedbackEl) {
            const text =
              kind === "challenge"
                ? (tutorRes.challenge || tutorRes.recommendation || tutorRes.explanation)
                : kind === "hint"
                ? (tutorRes.recommendation || tutorRes.explanation)
                : (tutorRes.explanation || tutorRes.recommendation);
            tutorFeedbackEl.textContent = text;
            applyDirection(tutorFeedbackEl, tutorRes.text_direction || tutorRes.detected_language);
          }
          if (aiReasoning) {
            aiReasoning.textContent = `${tutorRes.observation} ${tutorRes.recommendation}`;
            applyDirection(aiReasoning, tutorRes.text_direction || tutorRes.detected_language);
          }
          appendTelemetryEntry(`TUTOR_${kind.toUpperCase()}: Updated feedback`);
          if (tutorRes.mutation_required) {
            const mutRes = await applyMutation(sessionId, {
              latest_telemetry: liveSimState,
              tutor_decision: tutorRes,
            });
            if (mutRes.mutation && iframe.contentWindow) {
              iframe.contentWindow.postMessage(mutRes.mutation, "*");
              appendTelemetryEntry(`Applied tutor UI_MUTATION: ${mutRes.mutation.action}`);
            }
          }
        } catch (err) {
          showToast(err.message, true);
        } finally {
          if (tutorFeedbackEl) tutorFeedbackEl.classList.remove("jantra-loading-text");
        }
      });
    });

    // Tutor follow-up form & input (auto-detects ANY language typed by the student!)
    const followup = document.getElementById("followup-input");
    const followupForm = followup ? followup.closest("form") : null;
    if (followupForm) followupForm.removeAttribute("onsubmit");

    async function submitFollowupQuestion() {
      if (!followup || !followup.value.trim()) return;
      const q = followup.value.trim();
      followup.value = "";
      followup.disabled = true;
      const langToUse = resolveEffectiveLanguage(q, getPrefs().language || sessionData.language || "Auto");
      if (aiReasoning) aiReasoning.classList.add("jantra-loading-text");
      try {
        const tutorRes = await getTutorResponse(sessionId, q, liveSimState, langToUse);
        if (tutorExp) {
          tutorExp.textContent = tutorRes.explanation;
          applyDirection(tutorExp, tutorRes.text_direction || tutorRes.detected_language);
        }
        if (tutorFeedbackEl) {
          tutorFeedbackEl.textContent = tutorRes.recommendation || tutorRes.explanation;
          applyDirection(tutorFeedbackEl, tutorRes.text_direction || tutorRes.detected_language);
        }
        if (aiReasoning) {
          aiReasoning.textContent = `${tutorRes.observation} ${tutorRes.recommendation}`;
          applyDirection(aiReasoning, tutorRes.text_direction || tutorRes.detected_language);
        }
        const badgeLang = tutorRes.detected_language || langToUse;
        appendTelemetryEntry(`Tutor (${badgeLang}) answered: "${q.slice(0, 38)}"`);
        if (tutorRes.mutation_required) {
          const mutRes = await applyMutation(sessionId, {
            latest_telemetry: liveSimState,
            tutor_decision: tutorRes,
          });
          if (mutRes.mutation && iframe.contentWindow) {
            iframe.contentWindow.postMessage(mutRes.mutation, "*");
            appendTelemetryEntry(`Applied tutor UI_MUTATION: ${mutRes.mutation.action}`);
          }
        }
      } catch (err) {
        showToast(err.message, true);
      } finally {
        followup.disabled = false;
        followup.focus();
        if (aiReasoning) aiReasoning.classList.remove("jantra-loading-text");
      }
    }

    if (followupForm) {
      followupForm.addEventListener("submit", (e) => {
        e.preventDefault();
        submitFollowupQuestion();
      });
    } else if (followup) {
      followup.addEventListener("keydown", (e) => {
        if (e.key !== "Enter" || !followup.value.trim()) return;
        e.preventDefault();
        submitFollowupQuestion();
      });
    }
  }

  function initDiscoverPage() {
    if (!window.location.pathname.includes("synapse_discover_learning_topics")) return;

    document.querySelectorAll(".topic-card").forEach((card) => {
      card.style.cursor = "pointer";
      const heading = card.querySelector("h2, h3");
      const topicTitle = heading ? heading.textContent.trim() : "Interactive STEM Concept";

      // Intercept any LoadingGeneration anchor inside the card to create a session cleanly
      card.querySelectorAll("a[href]").forEach((anchor) => {
        const href = anchor.getAttribute("href") || "";
        if (href.includes("synapse_ai_generation_stages") || href.includes("LoadingGeneration")) {
          anchor.addEventListener("click", (e) => {
            e.preventDefault();
            e.stopPropagation();
            const qTopic = new URLSearchParams((href.split("?")[1] || "")).get("topic");
            launchTopicSession(qTopic || topicTitle, null, null, anchor);
          });
        }
      });

      card.addEventListener("click", (e) => {
        if (e.target.closest("a")) return;
        launchTopicSession(topicTitle, null, null, card);
      });
    });
  }

  async function initMySessionsPage() {
    const grid = document.getElementById("sessions-grid");
    if (!grid) return;

    const searchInput = document.getElementById("session-search");
    const subjectSelect = document.getElementById("subject-filter");
    const urlQ = new URLSearchParams(window.location.search).get("q");
    if (urlQ && searchInput) {
      searchInput.value = urlQ;
      searchInput.dispatchEvent(new Event("input"));
    }

    function applyDynamicFilter() {
      const q = (searchInput ? searchInput.value : "").trim().toLowerCase();
      const subj = subjectSelect ? subjectSelect.value : "all";
      grid.querySelectorAll(".session-card").forEach((card) => {
        const text = card.textContent.toLowerCase();
        const cardSubj = (card.getAttribute("data-subject") || "").toLowerCase();
        const matchesQuery = !q || text.includes(q);
        const matchesSubj = subj === "all" || cardSubj.includes(subj.toLowerCase());
        card.classList.toggle("hidden", !(matchesQuery && matchesSubj));
      });
    }

    try {
      const sessions = await listSessions();
      if (!Array.isArray(sessions) || sessions.length === 0) return;

      grid.innerHTML = "";
      sessions.forEach((s) => {
        const card = document.createElement("div");
        card.className = "session-card rounded-lg border border-outline bg-surface p-gutter-lg flex flex-col justify-between gap-gutter-md";
        card.setAttribute("data-subject", (s.subject || "STEM").toLowerCase());

        const meta = document.createElement("div");
        const topRow = document.createElement("div");
        topRow.className = "flex items-center justify-between gap-2";

        const badge = document.createElement("span");
        badge.className = "font-mono text-mono-sm text-primary";
        badge.textContent = `${s.status} · v${s.app_version} · ${s.subject || "STEM"}`;

        const timeLabel = document.createElement("span");
        timeLabel.className = "font-mono text-mono-sm text-on-surface-muted";
        timeLabel.textContent = formatRelativeTime(s.updated_at);

        topRow.appendChild(badge);
        topRow.appendChild(timeLabel);

        const title = document.createElement("h3");
        title.className = "font-title text-title-lg text-on-surface mt-2";
        title.textContent = s.topic;

        const details = document.createElement("p");
        details.className = "font-body text-body-md text-on-surface-muted mt-1";
        details.textContent = `${s.difficulty || "beginner"} · ${s.language || "English"} · ${s.event_count || 0} interactions`;

        meta.appendChild(topRow);
        meta.appendChild(title);
        meta.appendChild(details);

        const actions = document.createElement("div");
        actions.className = "flex items-center gap-gutter-sm";

        const link = document.createElement("a");
        link.href = `${ROUTE_MAP["dynamic-workspace/DynamicLearningWorkspace.html"]}?session_id=${encodeURIComponent(s.session_id)}`;
        link.className = "flex-1 inline-flex items-center justify-center rounded-full border border-primary px-4 py-2 text-sm text-on-background hover:bg-primary hover:text-on-primary transition-colors";
        link.textContent = s.has_app ? "Open Session" : "Resume Build";
        if (!s.has_app) {
          link.href = `${ROUTE_MAP["loading-generation/LoadingGeneration.html"]}?session_id=${encodeURIComponent(s.session_id)}&topic=${encodeURIComponent(s.topic)}`;
        }

        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "rounded-full border border-outline-strong px-3 py-2 text-xs font-label text-on-surface-muted hover:border-secondary hover:text-secondary transition-colors";
        delBtn.textContent = "Delete";
        delBtn.addEventListener("click", async () => {
          try {
            await deleteSession(s.session_id);
            card.remove();
            showToast("Session deleted");
          } catch (err) {
            showToast(err.message, true);
          }
        });

        actions.appendChild(link);
        actions.appendChild(delBtn);

        card.appendChild(meta);
        card.appendChild(actions);
        grid.appendChild(card);
      });

      if (searchInput) searchInput.addEventListener("input", applyDynamicFilter);
      if (subjectSelect) subjectSelect.addEventListener("change", applyDynamicFilter);
      applyDynamicFilter();
    } catch {}
  }

  function initSettingsPage() {
    if (!window.location.pathname.includes("synapse_settings")) return;
    const prefs = getPrefs();
    const saveBtn = document.getElementById("save-settings-btn");
    const nameInput = document.querySelector('input[type="text"]');
    const emailInput = document.querySelector('input[type="email"]');
    const selects = Array.from(document.querySelectorAll("main select"));
    const checkboxes = Array.from(document.querySelectorAll('main input[type="checkbox"]'));

    if (nameInput && prefs.fullName) nameInput.value = prefs.fullName;
    if (emailInput && prefs.email) emailInput.value = prefs.email;
    if (selects[0] && prefs.language) selects[0].value = prefs.language;
    if (selects[1] && prefs.difficulty) {
      const target = prefs.difficulty.charAt(0).toUpperCase() + prefs.difficulty.slice(1);
      Array.from(selects[1].options).forEach((o) => {
        if (o.text.toLowerCase() === target.toLowerCase()) selects[1].value = o.value;
      });
    }
    if (checkboxes[0]) checkboxes[0].checked = Boolean(prefs.reduceMotion);
    if (checkboxes[1]) checkboxes[1].checked = Boolean(prefs.highContrast);
    if (checkboxes[2]) checkboxes[2].checked = Boolean(prefs.notifications);

    if (saveBtn) {
      saveBtn.addEventListener("click", () => {
        const nextTheme = selects[2] ? selects[2].value.toLowerCase() : "";
        const reduceMotionVal = checkboxes[0] ? checkboxes[0].checked : false;
        savePrefs({
          fullName: nameInput ? nameInput.value.trim() : "",
          email: emailInput ? emailInput.value.trim() : "",
          language: selects[0] ? selects[0].value : "Auto",
          difficulty: selects[1] ? selects[1].value.toLowerCase() : "beginner",
          reduceMotion: reduceMotionVal,
          highContrast: checkboxes[1] ? checkboxes[1].checked : true,
          notifications: checkboxes[2] ? checkboxes[2].checked : true,
        });
        document.body.classList.toggle("jantra-reduce-motion", reduceMotionVal);
        if (typeof window.applyTheme === "function" && nextTheme) {
          if (nextTheme.includes("light")) window.applyTheme(true);
          else if (nextTheme.includes("dark")) window.applyTheme(false);
        }
        showToast("Preferences saved");
      });
    }
  }

  function initAuthPage() {
    if (!window.location.pathname.includes("synapse_login_sign_up")) return;
    const submitLink = document.getElementById("auth-submit-link");
    if (!submitLink) return;
    submitLink.addEventListener("click", () => {
      const nameEl = document.querySelector('#field-name input[type="text"]');
      const emailEl = document.getElementById("auth-email");
      const langEl = document.querySelector("#field-lang select");
      const patch = {};
      if (nameEl && nameEl.value.trim()) patch.fullName = nameEl.value.trim();
      if (emailEl && emailEl.value.trim()) patch.email = emailEl.value.trim();
      if (langEl && langEl.value) patch.language = langEl.value;
      if (Object.keys(patch).length > 0) savePrefs(patch);
    });
  }

  function initLanguageSystem() {
    if (document.getElementById("jantra-lang-widget")) return;

    const prefs = getPrefs();
    document.body.classList.toggle("jantra-reduce-motion", Boolean(prefs.reduceMotion));

    // Floating universal language switcher widget (bottom-left, clean & non-intrusive)
    const widget = document.createElement("div");
    widget.id = "jantra-lang-widget";

    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "jantra-lang-trigger";
    trigger.setAttribute("aria-label", "Select or auto-detect language");

    const dot = document.createElement("span");
    dot.className = "jantra-lang-dot";
    const labelSpan = document.createElement("span");
    labelSpan.id = "jantra-lang-label";

    function currentDisplayLabel(val) {
      if (isAutoLang(val)) return "Auto-Detect";
      const found = LANGUAGE_PRESETS.find((p) => p.key.toLowerCase() === String(val).toLowerCase());
      return found ? found.label : String(val);
    }

    labelSpan.textContent = currentDisplayLabel(prefs.language);
    trigger.appendChild(dot);
    trigger.appendChild(labelSpan);

    const popover = document.createElement("div");
    popover.className = "jantra-lang-popover";

    const head = document.createElement("div");
    head.className = "jantra-lang-head";
    const title = document.createElement("div");
    title.className = "jantra-lang-title";
    title.textContent = "Language · Any Language Supported";

    const customInput = document.createElement("input");
    customInput.type = "text";
    customInput.className = "jantra-lang-custom";
    customInput.placeholder = "Type any language (e.g. Nepali, Swahili)...";

    head.appendChild(title);
    head.appendChild(customInput);

    const list = document.createElement("div");
    list.className = "jantra-lang-list";

    function selectLanguage(langKey) {
      savePrefs({ language: langKey });
      labelSpan.textContent = currentDisplayLabel(langKey);
      list.querySelectorAll(".jantra-lang-item").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.langKey.toLowerCase() === langKey.toLowerCase());
      });
      widget.classList.remove("open");
      showToast(isAutoLang(langKey) ? "Language set to Auto-Detect (all languages)" : `Language set to ${currentDisplayLabel(langKey)}`);
    }

    LANGUAGE_PRESETS.forEach((preset) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "jantra-lang-item";
      btn.dataset.langKey = preset.key;
      btn.textContent = preset.label;
      if (preset.key.toLowerCase() === String(prefs.language || "Auto").toLowerCase()) {
        btn.classList.add("active");
      }
      btn.addEventListener("click", () => selectLanguage(preset.key));
      list.appendChild(btn);
    });

    customInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && customInput.value.trim()) {
        e.preventDefault();
        const custom = customInput.value.trim();
        customInput.value = "";
        selectLanguage(custom);
      }
    });

    trigger.addEventListener("click", (e) => {
      e.stopPropagation();
      widget.classList.toggle("open");
    });
    document.addEventListener("click", (e) => {
      if (!widget.contains(e.target)) widget.classList.remove("open");
    });

    popover.appendChild(head);
    popover.appendChild(list);
    widget.appendChild(popover);
    widget.appendChild(trigger);
    document.body.appendChild(widget);

    // Live instant typing language detection badge on prompt & tutor inputs
    const targetIds = ["hero-topic-input", "prompt-textarea", "dash-prompt", "followup-input"];
    targetIds.forEach((id) => {
      const input = document.getElementById(id);
      if (!input) return;

      const pill = document.createElement("div");
      pill.className = "jantra-lang-detect-pill";
      pill.setAttribute("aria-live", "polite");
      if (input.parentElement) {
        input.parentElement.appendChild(pill);
      }

      let timer = null;
      input.addEventListener("input", () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          const text = (input.value || "").trim();
          if (text.length < 3) {
            pill.classList.remove("visible");
            input.setAttribute("dir", "ltr");
            return;
          }
          const detected = detectLanguageLocal(text);
          applyDirection(input, detected.dir);
          const chosen = getPrefs().language;
          const showBadge =
            detected.language !== "English" ||
            detected.script !== "latin" ||
            isAutoLang(chosen);
          if (showBadge) {
            pill.textContent = `Detected: ${detected.nativeName}${detected.language !== detected.nativeName ? " (" + detected.language + ")" : ""}${detected.dir === "rtl" ? " · RTL" : ""}`;
            pill.classList.add("visible");
          } else {
            pill.classList.remove("visible");
          }
        }, 120);
      });
    });
  }

  const SPEECH_LOCALE_MAP = {
    english: "en-US",
    hinglish: "en-IN",
    hindi: "hi-IN",
    marathi: "mr-IN",
    bengali: "bn-IN",
    tamil: "ta-IN",
    telugu: "te-IN",
    gujarati: "gu-IN",
    kannada: "kn-IN",
    malayalam: "ml-IN",
    punjabi: "pa-IN",
    urdu: "ur-PK",
    arabic: "ar-SA",
    persian: "fa-IR",
    hebrew: "he-IL",
    spanish: "es-ES",
    french: "fr-FR",
    german: "de-DE",
    portuguese: "pt-BR",
    italian: "it-IT",
    russian: "ru-RU",
    ukrainian: "uk-UA",
    japanese: "ja-JP",
    korean: "ko-KR",
    chinese: "zh-CN",
    turkish: "tr-TR",
    indonesian: "id-ID",
    vietnamese: "vi-VN",
    polish: "pl-PL",
    thai: "th-TH",
    greek: "el-GR",
  };

  function getSpeechLocale() {
    const chosen = (getPrefs().language || "Auto").trim();
    if (isAutoLang(chosen)) return navigator.language || "en-US";
    return SPEECH_LOCALE_MAP[chosen.toLowerCase()] || navigator.language || "en-US";
  }

  function initVoiceSearch() {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    let activeSession = null;

    function stopActiveRecognition() {
      if (activeSession && typeof activeSession.stop === "function") {
        try {
          activeSession.stop();
        } catch {}
      }
    }

    function createMicButton(sizeClass, extraClass) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = ["jantra-voice-btn", sizeClass, extraClass].filter(Boolean).join(" ");
      btn.setAttribute("aria-label", "Search by voice");
      btn.setAttribute("aria-pressed", "false");
      btn.title = SpeechRec
        ? "Speak your topic — text will appear for you to confirm"
        : "Voice input requires Chrome or Edge";
      if (!SpeechRec) btn.classList.add("is-unsupported");
      const icon = document.createElement("span");
      icon.className = "material-symbols-outlined";
      icon.setAttribute("aria-hidden", "true");
      icon.textContent = "mic";
      btn.appendChild(icon);
      return { btn, icon };
    }

    function createStatusPill(anchorEl, isHero) {
      const pill = document.createElement("div");
      pill.className = "jantra-voice-status";
      pill.setAttribute("role", "status");
      pill.setAttribute("aria-live", "polite");
      const dot = document.createElement("span");
      dot.className = "jantra-voice-status-dot";
      const text = document.createElement("span");
      pill.appendChild(dot);
      pill.appendChild(text);

      if (isHero && anchorEl && anchorEl.parentElement) {
        anchorEl.parentElement.insertBefore(pill, anchorEl.nextSibling);
      } else if (anchorEl && anchorEl.parentElement) {
        anchorEl.parentElement.appendChild(pill);
      }
      return {
        pill,
        set(mode, msg) {
          pill.classList.remove("is-listening", "is-ready");
          if (!msg) {
            pill.classList.remove("visible");
            text.textContent = "";
            return;
          }
          if (mode === "listening") pill.classList.add("is-listening");
          if (mode === "ready") pill.classList.add("is-ready");
          text.textContent = msg;
          pill.classList.add("visible");
        },
      };
    }

    function attachVoiceControl(input, options) {
      if (!input || input.dataset.jantraVoiceBound === "1") return;
      input.dataset.jantraVoiceBound = "1";

      const isTextarea = input.tagName.toLowerCase() === "textarea";
      const isSearch = input.type === "search";
      const mode = options.mode; // "generate" | "search" | "followup"

      const { btn, icon } = createMicButton(
        isSearch || mode === "followup" ? "is-sm" : "",
        options.extraClass || ""
      );

      let statusAnchor = input;
      if (options.placement === "inline-after") {
        input.parentElement.insertBefore(btn, input.nextSibling);
        statusAnchor = input.closest("form") || input.parentElement;
      } else if (options.placement === "followup") {
        const sendBtn = input.parentElement.querySelector('button[type="submit"]');
        if (sendBtn) {
          input.parentElement.insertBefore(btn, sendBtn);
        } else {
          input.parentElement.appendChild(btn);
        }
        statusAnchor = input.closest("form") || input.parentElement;
      } else if (options.placement === "textarea") {
        const wrap = document.createElement("div");
        wrap.className = "jantra-voice-wrap";
        input.parentElement.insertBefore(wrap, input);
        wrap.appendChild(input);
        wrap.appendChild(btn);
        input.style.paddingRight = "56px";
        statusAnchor = wrap;
      } else if (options.placement === "search") {
        if (input.parentElement) {
          const pos = window.getComputedStyle(input.parentElement).position;
          if (pos === "static") input.parentElement.style.position = "relative";
          input.parentElement.appendChild(btn);
          input.style.paddingRight = "42px";
        }
        statusAnchor = null;
      }

      const status = statusAnchor && mode !== "search"
        ? createStatusPill(statusAnchor, options.placement === "inline-after")
        : null;

      let recognition = null;
      let listening = false;
      let hasTranscript = false;
      let baseText = "";

      function resetUi() {
        listening = false;
        btn.classList.remove("listening");
        btn.setAttribute("aria-pressed", "false");
        btn.setAttribute("aria-label", "Search by voice");
        btn.title = "Speak your topic — text will appear for you to confirm";
        icon.textContent = "mic";
        if (activeSession === recognition) activeSession = null;
      }

      input.addEventListener("input", (e) => {
        if (!e.isTrusted) return;
        input.dataset.jantraVoiceFilled = "0";
        if (status && !listening) status.set("", "");
      });

      const form = input.closest("form");
      if (form && status) {
        form.addEventListener("submit", () => status.set("", ""));
      }

      btn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();

        if (!SpeechRec) {
          showToast("Voice search isn't supported in this browser. Try Chrome or Edge.", true);
          return;
        }

        if (listening && recognition) {
          try {
            recognition.stop();
          } catch {}
          return;
        }

        stopActiveRecognition();

        recognition = new SpeechRec();
        recognition.lang = getSpeechLocale();
        recognition.interimResults = true;
        recognition.continuous = false;
        recognition.maxAlternatives = 1;
        activeSession = recognition;

        hasTranscript = false;
        const prevVal = (input.value || "").trim();
        baseText = isTextarea && prevVal && input.dataset.jantraVoiceFilled !== "1" ? `${prevVal} ` : "";

        recognition.onstart = () => {
          listening = true;
          btn.classList.add("listening");
          btn.setAttribute("aria-pressed", "true");
          btn.setAttribute("aria-label", "Stop voice input");
          btn.title = "Listening… click to stop";
          icon.textContent = "graphic_eq";
          if (status) {
            status.set("listening", "Listening… speak clearly, then review your text before confirming.");
          } else {
            showToast("Listening… speak your search query");
          }
        };

        recognition.onresult = (event) => {
          let finalPart = "";
          let interimPart = "";
          for (let i = 0; i < event.results.length; i += 1) {
            const res = event.results[i];
            const txt = res && res[0] ? String(res[0].transcript || "") : "";
            if (res.isFinal) finalPart += txt;
            else interimPart += txt;
          }
          const spoken = `${finalPart}${interimPart}`.trim();
          if (!spoken) return;
          hasTranscript = true;
          input.value = `${baseText}${spoken}`;
          input.dataset.jantraVoiceFilled = "1";
          input.dispatchEvent(new Event("input", { bubbles: true }));
        };

        recognition.onerror = (event) => {
          const code = event && event.error;
          if (code === "aborted") return;
          const msgMap = {
            "not-allowed": "Microphone access denied. Please allow mic permission and try again.",
            "service-not-allowed": "Microphone service is blocked in this browser.",
            "no-speech": "No speech detected — try speaking a little closer to the mic.",
            "audio-capture": "No microphone found on this device.",
            network: "Voice recognition requires an internet connection.",
          };
          const errMsg = msgMap[code] || `Voice input error (${code || "unknown"}).`;
          if (status) status.set("", "");
          showToast(errMsg, true);
        };

        recognition.onend = () => {
          resetUi();
          if (hasTranscript) {
            input.focus();
            try {
              const len = input.value.length;
              input.setSelectionRange(len, len);
            } catch {}
            const confirmMsg =
              mode === "generate"
                ? "Voice text ready — review it above and click Generate to confirm."
                : mode === "followup"
                ? "Voice text ready — review it and click Send to confirm."
                : "Voice text ready — review and press Enter to search.";
            if (status) {
              status.set("ready", confirmMsg);
            } else {
              showToast(confirmMsg);
            }
          } else if (status) {
            status.set("", "");
          }
        };

        try {
          recognition.start();
        } catch (err) {
          resetUi();
          showToast("Could not start microphone. Please try again.", true);
        }
      });
    }

    // 1. Primary prompt / topic Generate bars
    attachVoiceControl(document.getElementById("hero-topic-input"), {
      mode: "generate",
      placement: "inline-after",
    });
    attachVoiceControl(document.getElementById("dash-prompt"), {
      mode: "generate",
      placement: "textarea",
      extraClass: "is-textarea",
    });
    attachVoiceControl(document.getElementById("prompt-textarea"), {
      mode: "generate",
      placement: "textarea",
      extraClass: "is-textarea",
    });

    // 2. Workspace tutor follow-up bar
    attachVoiceControl(document.getElementById("followup-input"), {
      mode: "followup",
      placement: "followup",
    });

    // 3. Header / page search bars
    document.querySelectorAll('input[type="search"]').forEach((searchEl) => {
      attachVoiceControl(searchEl, {
        mode: "search",
        placement: "search",
        extraClass: "is-search",
      });
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    rewriteLinks();
    initGlobalSearchRedirect();
    initLanguageSystem();
    initVoiceSearch();
    initLandingPage();
    initPromptPage();
    initGenerationStagesPage();
    initWorkspacePage();
    initDiscoverPage();
    initMySessionsPage();
    initSettingsPage();
    initAuthPage();
  });
})();
