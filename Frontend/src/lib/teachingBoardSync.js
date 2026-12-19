/**
 * Progressive narration-to-board synchronization engine for SimuLearn's Dynamic Digital Teaching Board.
 *
 * Splits multilingual explanations (including English, Hindi, and Marathi Devanagari danda sentences),
 * calculates progressive reveal counts as speech advances, highlights the exact spoken concept, and
 * seamlessly switches to live doubt-solving before restoring previous lesson state.
 */

const LOCALE_MAP = {
  en: "en-US",
  hi: "hi-IN",
  mr: "mr-IN",
  es: "es-ES",
  fr: "fr-FR",
  de: "de-DE",
  "pt-BR": "pt-BR",
  ja: "ja-JP",
  ko: "ko-KR",
  zh: "zh-CN",
  ar: "ar-SA",
  it: "it-IT",
  nl: "nl-NL",
  tr: "tr-TR",
  pl: "pl-PL",
  vi: "vi-VN",
  id: "id-ID",
};

export const PIP_CORNERS = {
  "bottom-right": {
    id: "bottom-right",
    label: "Bottom Right",
    positionClass: "sm:bottom-4 sm:right-4",
    boardPaddingClass: "sm:pb-[268px]",
    subtitleClearClass: "sm:pr-[344px]",
  },
  "bottom-left": {
    id: "bottom-left",
    label: "Bottom Left",
    positionClass: "sm:bottom-4 sm:left-4",
    boardPaddingClass: "sm:pb-[268px]",
    subtitleClearClass: "sm:pl-[344px]",
  },
  "top-right": {
    id: "top-right",
    label: "Top Right",
    positionClass: "sm:top-4 sm:right-4",
    boardPaddingClass: "sm:pr-[344px]",
    subtitleClearClass: "",
  },
  "top-left": {
    id: "top-left",
    label: "Top Left",
    positionClass: "sm:top-4 sm:left-4",
    boardPaddingClass: "sm:pl-[344px]",
    subtitleClearClass: "",
  },
};

export function cyclePipCorner(currentCorner) {
  const order = ["bottom-right", "bottom-left", "top-left", "top-right"];
  const idx = order.indexOf(currentCorner);
  return order[(idx + 1) % order.length];
}

const FEMALE_HINT_RE =
  /\b(female|woman|zira|aria|jenny|sonia|libby|natasha|samantha|victoria|karen|moira|tessa|susan|hazel|neerja|swara|heera|kalpana|aditi|raveena|lekha|ananya|aarohi|ann|annie|judy|june|elenora|marieke)\b/i;
const MALE_HINT_RE =
  /\b(male|man|david|mark|guy|ryan|daniel|george|oliver|arthur|alex|prabhat|hemant|ravi|madhur|aarav|manohar|shawn|dexter|silas|bryan|sawyer|wayne)\b/i;

export function inferSpeakerGender(avatarGender = "", avatarName = "") {
  const explicit = String(avatarGender || "").trim().toLowerCase();
  if (explicit === "female" || explicit === "male") return explicit;
  const name = String(avatarName || "").trim();
  if (FEMALE_HINT_RE.test(name)) return "female";
  if (MALE_HINT_RE.test(name)) return "male";
  return "";
}

export function selectMatchingSpeechVoice(voices = [], langCode = "en", avatarGender = "", avatarName = "") {
  if (!Array.isArray(voices) || voices.length === 0) return null;
  const locale = resolveSpeechLocale(langCode).toLowerCase();
  const prefix = locale.split("-")[0];
  const targetGender = inferSpeakerGender(avatarGender, avatarName);

  let best = null;
  let bestScore = -Infinity;

  for (const voice of voices) {
    const vLang = String(voice?.lang || "").toLowerCase();
    const vName = String(voice?.name || "");
    let score = 0;

    if (vLang === locale) score += 20;
    else if (vLang.startsWith(prefix)) score += 12;
    else if (prefix === "mr" && vLang.startsWith("hi")) score += 6; // Closest Devanagari fallback when OS lacks mr-IN
    else score -= 10;

    if (targetGender === "female") {
      if (FEMALE_HINT_RE.test(vName)) score += 30;
      else if (MALE_HINT_RE.test(vName)) score -= 30;
    } else if (targetGender === "male") {
      if (MALE_HINT_RE.test(vName)) score += 30;
      else if (FEMALE_HINT_RE.test(vName)) score -= 30;
    }

    if (score > bestScore) {
      bestScore = score;
      best = voice;
    }
  }

  return best;
}

export function resolveSpeechLocale(langCode) {
  return LOCALE_MAP[langCode] || langCode || "en-US";
}

export function splitTeachingSentences(text) {
  if (!text) return [];
  const normalized = String(text).replace(/\s+/g, " ").trim();
  if (!normalized) return [];
  const matches = normalized.match(/[^.!?।\u0964\u0965]+[.!?।\u0964\u0965]+|[^.!?।\u0964\u0965]+$/g);
  return matches ? matches.map((s) => s.trim()).filter(Boolean) : [normalized];
}

function detectFocusZone(sentence, segment, progressRatio, showExample, showCode, showFormula, visibleNotesCount) {
  const lower = String(sentence || "").toLowerCase();
  if (
    showExample &&
    /(example|consider|suppose|trace|walkthrough|calculate|output|उदाहरण|समजा|मान लीजिए|गिनती)/i.test(lower)
  ) {
    return "example";
  }
  if (
    (showCode || showFormula) &&
    /(formula|equation|code|function|loop|syntax|complexity|सूत्र|समीकरण|कोड|फॉर्मूला)/i.test(lower)
  ) {
    return showFormula && !showCode ? "formula" : "code";
  }
  if (
    visibleNotesCount > 0 &&
    /(remember|important|takeaway|note|summary|recap|key point|लक्षात|महत्त्व|महत्वपूर्ण|ध्यान|निष्कर्ष)/i.test(
      lower
    )
  ) {
    return "notes";
  }
  if (
    (segment?.diagram_steps || []).length > 0 &&
    /(diagram|step|stage|flow|process|next|arrow|आकृती|टप्पा|चरण|प्रक्रिया)/i.test(lower)
  ) {
    return "diagram";
  }

  if (progressRatio <= 0.25 && (segment?.definition || segment?.subtitles)) return "definition";
  if (progressRatio <= 0.55 && (segment?.diagram_steps || []).length > 0) return "diagram";
  if (progressRatio <= 0.72 && (showCode || showFormula)) return showFormula && !showCode ? "formula" : "code";
  if (progressRatio <= 0.88 && showExample) return "example";
  if (visibleNotesCount > 0) return "notes";
  return (segment?.diagram_steps || []).length > 0 ? "diagram" : "definition";
}

export function computeBoardState({
  segment,
  sentenceIndex = 0,
  playbackState = "idle",
  previewFullBoard = false,
  segmentCompleted = false,
}) {
  if (!segment) {
    return {
      sentences: [],
      activeSentenceIndex: 0,
      currentSentence: "",
      progressRatio: 0,
      showDefinition: false,
      visibleDiagramCount: 0,
      activeDiagramIndex: -1,
      showFormula: false,
      showCode: false,
      showExample: false,
      visibleNotesCount: 0,
      activeFocusZone: "definition",
      revealAll: false,
    };
  }

  const sentences = splitTeachingSentences(segment.spoken_script);
  const total = Math.max(1, sentences.length);
  const safeSentenceIdx = Math.min(Math.max(0, sentenceIndex), Math.max(0, sentences.length - 1));
  const progressRatio = sentences.length > 0 ? (safeSentenceIdx + 1) / total : 1;

  const isNarrating = playbackState === "teaching" || playbackState === "answering" || playbackState === "paused";
  const revealAll = Boolean(previewFullBoard || segmentCompleted || (!isNarrating && sentenceIndex === 0));

  const diagramSteps = segment.diagram_steps || [];
  const keyNotes = segment.key_notes || [];

  const visibleDiagramCount =
    diagramSteps.length === 0
      ? 0
      : revealAll
        ? diagramSteps.length
        : Math.min(diagramSteps.length, Math.max(1, Math.ceil(progressRatio * diagramSteps.length)));

  const activeDiagramIndex =
    diagramSteps.length === 0
      ? -1
      : Math.min(diagramSteps.length - 1, Math.floor((safeSentenceIdx / total) * diagramSteps.length));

  const hasShortScript = sentences.length <= 2;
  const showFormula = Boolean(segment.formula) && (revealAll || hasShortScript || progressRatio >= 0.25);
  const showCode = Boolean(segment.diagram_code) && (revealAll || hasShortScript || progressRatio >= 0.34);
  const showExample = Boolean(segment.worked_example) && (revealAll || hasShortScript || progressRatio >= 0.48);

  const visibleNotesCount =
    keyNotes.length === 0
      ? 0
      : revealAll
        ? keyNotes.length
        : progressRatio < 0.5 && !hasShortScript
          ? 0
          : Math.min(
              keyNotes.length,
              Math.max(1, Math.ceil(((progressRatio - 0.35) / 0.65) * keyNotes.length))
            );

  const currentSentence = sentences[safeSentenceIdx] || segment.subtitles || "";
  const activeFocusZone = detectFocusZone(
    currentSentence,
    segment,
    progressRatio,
    showExample,
    showCode,
    showFormula,
    visibleNotesCount
  );

  return {
    sentences,
    activeSentenceIndex: safeSentenceIdx,
    currentSentence,
    progressRatio,
    showDefinition: Boolean(segment.definition || segment.subtitles),
    visibleDiagramCount,
    activeDiagramIndex,
    showFormula,
    showCode,
    showExample,
    visibleNotesCount,
    activeFocusZone,
    revealAll,
  };
}
