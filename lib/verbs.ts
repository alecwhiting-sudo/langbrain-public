// Verbs are stored once, in polite (-masu) form. Plain form and every other
// conjugation are worked out here when needed, so nothing extra is stored.
// Runs in the browser and on the server.

export type VerbClass = "godan" | "ichidan" | "suru" | "kuru";
export const VERB_CLASSES: VerbClass[] = ["godan", "ichidan", "suru", "kuru"];

// For godan verbs: the last kana of the -masu stem decides every other ending.
const ROWS: Record<string, { a: string; u: string; e: string; o: string; te: string; ta: string }> = {
  い: { a: "わ", u: "う", e: "え", o: "お", te: "って", ta: "った" },
  き: { a: "か", u: "く", e: "け", o: "こ", te: "いて", ta: "いた" },
  ぎ: { a: "が", u: "ぐ", e: "げ", o: "ご", te: "いで", ta: "いだ" },
  し: { a: "さ", u: "す", e: "せ", o: "そ", te: "して", ta: "した" },
  ち: { a: "た", u: "つ", e: "て", o: "と", te: "って", ta: "った" },
  に: { a: "な", u: "ぬ", e: "ね", o: "の", te: "んで", ta: "んだ" },
  び: { a: "ば", u: "ぶ", e: "べ", o: "ぼ", te: "んで", ta: "んだ" },
  み: { a: "ま", u: "む", e: "め", o: "も", te: "んで", ta: "んだ" },
  り: { a: "ら", u: "る", e: "れ", o: "ろ", te: "って", ta: "った" },
};

const E_ROW = "えけげせぜてでねべぺめれ";

// Common ichidan verbs whose stem ends in an i-sound, which would otherwise look godan.
const ICHIDAN_I = new Set([
  "見ます", "みます", "起きます", "おきます", "います", "できます", "出来ます", "借ります", "かります",
  "浴びます", "あびます", "降ります", "足ります", "たります", "着ます", "落ちます", "おちます",
  "過ぎます", "すぎます", "信じます", "しんじます", "感じます", "かんじます", "生きます", "似ます",
  "煮ます", "閉じます", "とじます", "伸びます", "のびます",
]);

// Verbs for things that happen rather than things someone chooses to do: the weather clears,
// a parcel arrives, a door opens by itself. "Can", "please", "want to" and "let's" make no sense
// for them, and some of those forms would be a different verb (開く "can" form あける is 開ける).
// Written as "kanji|kana" so 開きます read あきます (opens by itself) is not 開きます read ひらきます.
const HAPPENS = new Set([
  "|あります", "|できます", "出来ます|できます", "晴れます|はれます", "壊れます|こわれます",
  "届きます|とどきます", "開きます|あきます", "閉まります|しまります", "始まります|はじまります",
  "生まれます|うまれます", "足ります|たります", "要ります|いります", "|かかります", "違います|ちがいます",
  "困ります|こまります", "疲れます|つかれます", "落ちます|おちます",
]);
const NEEDS_CHOICE = ["potential", "tekudasai", "tai", "mashou", "you"];

// Best guess at the class from the polite form. An explicit class always wins over this.
export function inferVerbClass(kana: string, kanji?: string | null): VerbClass | null {
  if (!kana.endsWith("ます") || kana.length < 3) return null;
  if (kanji?.endsWith("来ます") || (kana === "きます" && !kanji)) return "kuru";
  if (kana === "します") return "suru";
  if (ICHIDAN_I.has(kanji || kana)) return "ichidan";
  const last = kana.at(-3)!;
  if (E_ROW.includes(last)) return "ichidan";
  return ROWS[last] ? "godan" : null;
}

type Core = { stem: string; dict: string; nai: string; te: string; ta: string; potential: string | null; volitional: string };

// `masu` may be the kana spelling or the kanji spelling; `kana` is always the kana spelling.
function core(masu: string, kana: string, cls: VerbClass): Core | null {
  if (!masu.endsWith("ます")) return null;
  const stem = masu.slice(0, -2);
  const base = stem.slice(0, -1);
  if (cls === "ichidan") {
    return { stem, dict: stem + "る", nai: stem + "ない", te: stem + "て", ta: stem + "た",
      potential: kana === "できます" || kana === "くれます" ? null : stem + "られる", volitional: stem + "よう" };
  }
  if (cls === "suru") {
    if (!stem.endsWith("し")) return null;
    return { stem, dict: base + "する", nai: base + "しない", te: base + "して", ta: base + "した",
      potential: base + "できる", volitional: base + "しよう" };
  }
  if (cls === "kuru") {
    if (stem.endsWith("来")) {
      return { stem, dict: stem + "る", nai: stem + "ない", te: stem + "て", ta: stem + "た",
        potential: stem + "られる", volitional: stem + "よう" };
    }
    if (!stem.endsWith("き")) return null;
    return { stem, dict: base + "くる", nai: base + "こない", te: base + "きて", ta: base + "きた",
      potential: base + "こられる", volitional: base + "こよう" };
  }
  const r = ROWS[stem.at(-1) ?? ""];
  if (!r) return null;
  const iku = kana === "いきます" || kana.endsWith("ていきます"); // 行く is the one verb whose て-form breaks the pattern
  const aru = kana === "あります";
  const noPotential = aru || kana === "わかります";
  return {
    stem, dict: base + r.u,
    nai: aru ? "ない" : base + r.a + "ない",
    te: base + (iku ? "って" : r.te),
    ta: base + (iku ? "った" : r.ta),
    potential: noPotential ? null : base + r.e + "る",
    volitional: base + r.o + "う",
  };
}

export type VerbForm = { key: string; label: string; hint: string; text: string };

// The forms most worth learning first, in a sensible order.
function list(c: Core, masu: string, v: string, happens: boolean): VerbForm[] {
  const naiPast = c.nai.slice(0, -1) + "かった";
  const rows: (VerbForm | null)[] = [
    { key: "masu", label: "Polite", hint: v, text: masu },
    { key: "masen", label: "Polite negative", hint: `don't ${v}`, text: c.stem + "ません" },
    { key: "mashita", label: "Polite past", hint: `${v} (past)`, text: c.stem + "ました" },
    { key: "masendeshita", label: "Polite past negative", hint: `didn't ${v}`, text: c.stem + "ませんでした" },
    { key: "dict", label: "Plain", hint: v, text: c.dict },
    { key: "nai", label: "Plain negative", hint: `don't ${v}`, text: c.nai },
    { key: "ta", label: "Plain past", hint: `${v} (past)`, text: c.ta },
    { key: "nakatta", label: "Plain past negative", hint: `didn't ${v}`, text: naiPast },
    { key: "te", label: "Te-form", hint: "and then… / links to other verbs", text: c.te },
    { key: "teimasu", label: "Doing now", hint: `in the middle of: ${v}`, text: c.te + "います" },
    { key: "tekudasai", label: "Please do", hint: `please ${v}`, text: c.te + "ください" },
    { key: "tai", label: "Want to", hint: `want to ${v}`, text: c.stem + "たい" },
    { key: "mashou", label: "Let's (polite)", hint: `let's ${v}`, text: c.stem + "ましょう" },
    { key: "you", label: "Let's (plain)", hint: `let's ${v}`, text: c.volitional },
    c.potential ? { key: "potential", label: "Can", hint: `can ${v}`, text: c.potential } : null,
    { key: "tara", label: "If / when", hint: `if or when (someone) ${v}`, text: c.ta + "ら" },
  ];
  const skip = masu.endsWith("あります") && c.nai === "ない" ? ["teimasu", ...NEEDS_CHOICE] : happens ? NEEDS_CHOICE : [];
  return rows.filter((r): r is VerbForm => r !== null && !skip.includes(r.key));
}

// "to eat, to dine" -> "eat"
export function baseMeaning(english: string): string {
  return english.split(",")[0].replace(/\(.*?\)/g, "").replace(/^to\s+/i, "").trim();
}

export type Conjugation = { key: string; label: string; hint: string; kana: string; kanji: string | null };

export function conjugate(item: { kana: string; kanji: string | null; english: string; verb_class: string | null }): Conjugation[] | null {
  const cls = item.verb_class as VerbClass | null;
  if (!cls || !VERB_CLASSES.includes(cls)) return null;
  const v = baseMeaning(item.english);
  const kanaCore = core(item.kana, item.kana, cls);
  if (!kanaCore) return null;
  const happens = HAPPENS.has(`${item.kanji ?? ""}|${item.kana}`);
  const kanaForms = list(kanaCore, item.kana, v, happens);
  const kanjiCore = item.kanji ? core(item.kanji, item.kana, cls) : null;
  const kanjiForms = kanjiCore && item.kanji ? list(kanjiCore, item.kanji, v, happens) : null;
  return kanaForms.map((f, i) => ({ key: f.key, label: f.label, hint: f.hint, kana: f.text, kanji: kanjiForms?.[i]?.text ?? null }));
}

// The plain (dictionary) form, or null when the item is not a verb we can conjugate.
export function plainForm(item: Parameters<typeof conjugate>[0]): { kana: string; kanji: string | null } | null {
  const dict = conjugate(item)?.find((f) => f.key === "dict");
  return dict ? { kana: dict.kana, kanji: dict.kanji } : null;
}
