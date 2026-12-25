"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { toRomaji } from "@/lib/romaji";
import { conjugate } from "@/lib/verbs";
import { keepAudioAwake, speak } from "@/lib/speech";
import { SilentTip } from "../silent-tip";

// Review works in lessons: choose what to practise and how many words, go through a fixed list,
// then see one summary that confirms every answer was saved. Each answer is still saved the moment
// it is given, so closing the app part way through never loses anything.

type Item = {
  id: string; kanji: string | null; kana: string; romaji: string; english: string;
  verb_class: string | null; part_of_speech: string | null; status: string;
  skill: "listen" | "speak"; // listen: Japanese to English; speak: English to Japanese
};
type Direction = "ja_en" | "en_ja" | "mix";
type Focus = "all" | "verbs" | "other";
type Rating = "again" | "hard" | "good";
const DIRECTIONS: Direction[] = ["ja_en", "en_ja", "mix"];
const DIRECTION_LABEL: Record<Direction, string> = { ja_en: "JP → EN", en_ja: "EN → JP", mix: "Both ways" };
const DIRECTION_SAID: Record<Direction, string> = {
  ja_en: "Japanese to English", en_ja: "English to Japanese", mix: "Both ways",
};
const FOCUSES: Focus[] = ["all", "verbs", "other"];
const FOCUS_LABEL: Record<Focus, string> = { all: "All words", verbs: "Verbs", other: "Other words" };
const SIZES = [10, 20, 30];
const SIZE_KEY = "langbrain.lessonSize";
type Settings = {
  show_kanji: boolean; show_romaji: boolean; verb_form: "polite" | "plain"; show_conjugations: boolean;
  review_direction: Direction; review_focus: Focus;
};
type Counts = { due: number; next_due_at: string | null };
type Answer = {
  item: Item; rating: Rating; before: string;
  after: string | null; state: "saving" | "saved" | "failed";
};

function when(iso: string | null) {
  if (!iso) return "";
  const mins = Math.max(1, Math.round((new Date(iso).getTime() - Date.now()) / 60000));
  if (mins < 60) return `in about ${mins} min`;
  if (mins < 60 * 36) return `in about ${Math.round(mins / 60)} hours`;
  return `in about ${Math.round(mins / 1440)} days`;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function Review() {
  const [phase, setPhase] = useState<"setup" | "lesson" | "summary">("setup");
  const [size, setSize] = useState(20);
  const [preview, setPreview] = useState<Item[] | null>(null);
  const [lesson, setLesson] = useState<Item[]>([]);
  const [pos, setPos] = useState(0);
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [counts, setCounts] = useState<Counts>({ due: 0, next_due_at: null });
  const [settings, setSettings] = useState<Settings>({
    show_kanji: false, show_romaji: false, verb_form: "polite", show_conjugations: false, review_direction: "ja_en", review_focus: "all",
  });
  const [hint, setHint] = useState(false);
  // With Listen first on, the word stays hidden until he hears it. "Show the word" lifts that for one card.
  const [showWord, setShowWord] = useState(false);
  // Set when the voice failed to start. The word is then shown, since there is nothing to listen to.
  const [soundTrouble, setSoundTrouble] = useState(false);
  const [listenFirst, setListenFirst] = useState(true);
  const [revealed, setRevealed] = useState(false);
  const [error, setError] = useState("");
  // Answers are sent one after another, in order, so Undo always takes back the right one.
  const pending = useRef<Promise<unknown>>(Promise.resolve());
  const say = useCallback((text: string) => {
    speak(text, () => setSoundTrouble(true), () => setSoundTrouble(false));
  }, []);

  // What a lesson with the current choices would contain.
  const loadPreview = useCallback(async (n: number) => {
    setPreview(null);
    const r = await fetch(`/api/review?size=${n}`, { cache: "no-store" });
    if (!r.ok) { setError("Could not load words. Check your connection and try again."); return; }
    const d = await r.json();
    setPreview(d.items); setCounts(d.counts); setSettings(d.settings); setError("");
  }, []);

  useEffect(() => {
    const saved = Number(localStorage.getItem(SIZE_KEY));
    const n = SIZES.includes(saved) ? saved : 20;
    // Reading the saved lesson length can only happen in the browser, after the first render.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSize(n);
    loadPreview(n);
  }, [loadPreview]);

  // Keep the phone's audio awake only while a lesson is running, and stop it on leaving the screen.
  useEffect(() => { if (phase !== "lesson") keepAudioAwake(false); }, [phase]);
  useEffect(() => () => keepAudioAwake(false), []);

  const current = phase === "lesson" ? lesson[pos] : undefined;
  const forms = current ? conjugate(current) : null;
  const plain = forms?.find((f) => f.key === "dict");
  const usePlain = settings.verb_form === "plain" && !!plain;
  const face = (it: Item) => {
    const p = settings.verb_form === "plain" ? conjugate(it)?.find((f) => f.key === "dict") : null;
    return p ? p.kana : it.kana;
  };
  const head = current && {
    kana: usePlain ? plain!.kana : current.kana,
    kanji: usePlain ? plain!.kanji : current.kanji,
  };
  const toJapanese = current?.skill === "speak";
  const isNew = current?.status === "new";
  // The answer only ever appears when he taps Show answer, new words included.
  const open = revealed;
  const textVisible = open || showWord || soundTrouble || (!listenFirst && !toJapanese);

  function resetCard() { setRevealed(false); setHint(false); setShowWord(false); }

  function start() {
    if (!preview?.length) return;
    keepAudioAwake(true); // inside the tap, so the phone allows it
    setLesson(preview); setPos(0); setAnswers([]); resetCard(); setPhase("lesson");
    window.scrollTo({ top: 0 });
    // Inside the tap, so the phone allows the sound.
    if (listenFirst && preview[0].skill === "listen") say(face(preview[0]));
  }

  function send(index: number, a: Answer) {
    const update = (patch: Partial<Answer>) =>
      setAnswers((list) => list.map((x, i) => (i === index ? { ...x, ...patch } : x)));
    pending.current = pending.current.then(async () => {
      try {
        const r = await fetch("/api/review", {
          method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({ item_id: a.item.id, rating: a.rating, skill: a.item.skill }),
        });
        if (!r.ok) throw new Error();
        const d = await r.json();
        update({ state: "saved", after: d.status ?? null });
      } catch {
        update({ state: "failed" });
      }
    });
  }

  function rate(rating: Rating) {
    if (!current) return;
    const a: Answer = { item: current, rating, before: current.status, after: null, state: "saving" };
    const index = answers.length;
    setAnswers((list) => [...list, a]);
    send(index, a);
    resetCard();
    window.scrollTo({ top: 0 });
    const next = lesson[pos + 1];
    if (!next) { setPhase("summary"); return; }
    setPos(pos + 1);
    // Speaking here, inside the tap, is what lets phones play the next word without another tap.
    if (listenFirst && next.skill === "listen") say(face(next));
  }

  async function undo() {
    if (!answers.length) return;
    await pending.current;
    const last = answers[answers.length - 1];
    if (last.state === "saved") await fetch("/api/review", { method: "DELETE" });
    setAnswers((list) => list.slice(0, -1));
    setPos((p) => Math.max(0, p - 1));
    resetCard();
  }

  function retryFailed() {
    answers.forEach((a, i) => {
      if (a.state !== "failed") return;
      setAnswers((list) => list.map((x, j) => (j === i ? { ...x, state: "saving" } : x)));
      send(i, a);
    });
  }

  function backToSetup() {
    setPhase("setup"); setLesson([]); setAnswers([]); setPos(0); resetCard();
    loadPreview(size);
  }

  async function steer(patch: Partial<Pick<Settings, "review_direction" | "review_focus">>) {
    await change(patch);
    loadPreview(size);
  }

  function chooseSize(n: number) {
    setSize(n);
    localStorage.setItem(SIZE_KEY, String(n));
    loadPreview(n);
  }

  async function change(patch: Partial<Settings>) {
    setSettings((s) => ({ ...s, ...patch }));
    await fetch("/api/settings", {
      method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(patch),
    });
  }

  const tools = (
    <div className="tools">
      {settings.review_direction !== "en_ja" && (
        <button className="pill" aria-pressed={listenFirst} onClick={() => setListenFirst(!listenFirst)}>
          Listen first
        </button>
      )}
      <button className="pill" aria-pressed={settings.show_kanji} onClick={() => change({ show_kanji: !settings.show_kanji })}>
        Kanji
      </button>
      <button className="pill" aria-pressed={settings.show_romaji} onClick={() => change({ show_romaji: !settings.show_romaji })}>
        Romaji
      </button>
      <button className="pill" aria-pressed={settings.show_conjugations} onClick={() => change({ show_conjugations: !settings.show_conjugations })}>
        Verb forms
      </button>
      <button className="pill choice" onClick={() => change({ verb_form: settings.verb_form === "polite" ? "plain" : "polite" })}
        aria-label={`Verbs shown in ${settings.verb_form} form. Tap to switch.`}>
        {settings.verb_form === "polite" ? "Polite form" : "Plain form"}
      </button>
      {phase === "lesson" && (
        <button className="undo" onClick={undo} disabled={answers.length === 0}>{"\u21a9\ufe0e"} Undo</button>
      )}
    </div>
  );

  // ---------- before a lesson ----------
  if (phase === "setup") {
    const fresh = preview?.filter((i) => i.status === "new").length ?? 0;
    const due = (preview?.length ?? 0) - fresh;
    return (
      <main className="page">
        <div className="bar">
          <Link className="home" href="/">← Home</Link>
          <div className="track" />
        </div>
        <h1 className="setup-title">Review</h1>
        <div className="steer">
          <div className="seg-label">Which way</div>
          <div className="seg" role="group" aria-label="Which way to test">
            {DIRECTIONS.map((d) => (
              <button key={d} aria-pressed={settings.review_direction === d} aria-label={DIRECTION_SAID[d]}
                onClick={() => { if (settings.review_direction !== d) steer({ review_direction: d }); }}>
                {DIRECTION_LABEL[d]}
              </button>
            ))}
          </div>
          <div className="seg-label">Which words</div>
          <div className="seg" role="group" aria-label="Which words">
            {FOCUSES.map((f) => (
              <button key={f} aria-pressed={settings.review_focus === f}
                onClick={() => { if (settings.review_focus !== f) steer({ review_focus: f }); }}>
                {FOCUS_LABEL[f]}
              </button>
            ))}
          </div>
          <div className="seg-label">How many</div>
          <div className="seg" role="group" aria-label="Lesson length">
            {SIZES.map((n) => (
              <button key={n} aria-pressed={size === n} onClick={() => { if (size !== n) chooseSize(n); }}>
                {n} words
              </button>
            ))}
          </div>
        </div>

        {error && <p className="lead" role="alert" style={{ marginTop: 16 }}>{error}</p>}

        <div className="word">
          {preview === null ? (
            <div className="kana" lang="ja">…</div>
          ) : preview.length ? (
            <>
              <p className="lesson-size">{plural(preview.length, "word")}</p>
              <p className="lead">
                {[due && `${due} due for review`, fresh && `${fresh} new`].filter(Boolean).join(" · ")}
                {preview.length < size ? `. That's everything ready right now.` : ""}
              </p>
              <button className="show" onClick={start}>Start lesson</button>
              <SilentTip />
            </>
          ) : (
            <>
              <div className="kana" lang="ja">おわり</div>
              <p className="lead">
                {settings.review_direction === "en_ja" && !counts.next_due_at
                  ? "Nothing to say yet. Words come here once you know them by ear."
                  : "Nothing to practise right now."}
                {counts.next_due_at ? ` The next word is due ${when(counts.next_due_at)}.` : ""}
              </p>
            </>
          )}
        </div>
        <div className="dock">{tools}</div>
      </main>
    );
  }

  // ---------- after a lesson ----------
  if (phase === "summary") {
    const saving = answers.filter((a) => a.state === "saving").length;
    const failed = answers.filter((a) => a.state === "failed").length;
    const saved = answers.length - saving - failed;
    const by = (r: Rating) => answers.filter((a) => a.rating === r).length;
    const done = answers.filter((a) => a.state === "saved");
    const nowKnown = done.filter((a) => a.after === "known" && a.before !== "known").length;
    const slipped = done.filter((a) => a.before === "known" && a.after !== "known").length;
    const firstTime = done.filter((a) => a.before === "new").length;
    const early = answers.length < lesson.length;
    return (
      <main className="page">
        <div className="bar">
          <Link className="home" href="/">← Home</Link>
          <div className="track"><i style={{ width: "100%" }} /></div>
        </div>
        <div className="word summary">
          <div className="tag">{early ? "Lesson finished early" : "Lesson complete"}</div>
          {answers.length === 0 ? (
            <p className="lead">No answers were given, so nothing changed.</p>
          ) : saving ? (
            <p className="saved-line" role="status">Saving your answers…</p>
          ) : failed ? (
            <>
              <p className="saved-line bad" role="alert">
                {plural(failed, "answer")} did not save{saved ? ` (${saved} did)` : ""}.
              </p>
              <button className="show" onClick={retryFailed}>Try again</button>
            </>
          ) : (
            <p className="saved-line" role="status">✓ {plural(saved, "answer")} saved</p>
          )}
          {answers.length > 0 && (
            <>
              <div className="tally">
                <span className="t-got">Got it {by("good")}</span>
                <span className="t-hard">Hard {by("hard")}</span>
                <span className="t-forgot">Forgot {by("again")}</span>
              </div>
              {!saving && (
                <ul className="moves">
                  {nowKnown > 0 && <li>{plural(nowKnown, "word")} now known</li>}
                  {firstTime > 0 && <li>{plural(firstTime, "word")} practised for the first time</li>}
                  {slipped > 0 && <li>{plural(slipped, "word")} slipped back, and will come round again soon</li>}
                </ul>
              )}
            </>
          )}
        </div>
        <div className="dock summary-actions">
          <button className="show" onClick={backToSetup}>Another lesson</button>
          <div className="summary-links">
            <Link href="/progress">See progress</Link>
            <Link href="/">Home</Link>
          </div>
        </div>
      </main>
    );
  }

  // ---------- during a lesson ----------
  const pct = lesson.length ? (pos / lesson.length) * 100 : 0;
  return (
    <main className="page">
      <div className="bar">
        <Link className="home" href="/">← Home</Link>
        <div className="track"><i style={{ width: `${pct}%` }} /></div>
        <span>{pos + 1} / {lesson.length}</span>
        <button className="finish" onClick={() => setPhase("summary")}>Finish</button>
      </div>

      {error && <p className="lead" role="alert" style={{ marginTop: 16 }}>{error}</p>}

      {current && head && (
        <div className="word">
          {isNew && <div className="tag">{toJapanese ? "First time saying it" : "New word"}</div>}
          {toJapanese && (
            <>
              <div className="prompt">{current.english}</div>
              {current.part_of_speech && <div className="pos">{current.part_of_speech}</div>}
              {!open && (hint ? (
                <div className="hint" lang="ja">{head.kana.slice(0, 1)}…</div>
              ) : (
                <button className="hint-btn" onClick={() => setHint(true)}>Hint</button>
              ))}
            </>
          )}
          {toJapanese && !open ? null : textVisible ? (
            <>
              <div className={`kanji${settings.show_kanji ? " on" : ""}`} lang="ja">
                {settings.show_kanji ? head.kanji ?? "" : ""}
              </div>
              <div className="kana" lang="ja">{head.kana}</div>
              <div className="romaji">{settings.show_romaji && open ? toRomaji(head.kana) : ""}</div>
            </>
          ) : (
            <>
              <div className="hidden-word" aria-hidden="true">？</div>
              <p className="listen-note">Listen first is on: hear the word, then say what it means.</p>
            </>
          )}
          {(!toJapanese || open) && (
            <button className={`play${textVisible ? "" : " big"}`} onClick={() => say(head.kana)}>▶ Hear it</button>
          )}
          {!textVisible && !toJapanese && (
            <button className="hint-btn" onClick={() => setShowWord(true)}>Show the word</button>
          )}
          {soundTrouble && (
            <p className="sound-note" role="status">
              No sound came out, so the word is shown. Check the volume and the silent switch, then try ▶ again.
            </p>
          )}

          {open ? (
            !toJapanese && <div className="meaning">{current.english}</div>
          ) : (
            <button className="show" onClick={() => { setRevealed(true); if (toJapanese) say(head.kana); }}>Show answer</button>
          )}

          {open && settings.show_conjugations && forms && (
            <ul className="forms" aria-label="Verb forms">
              {forms.map((f) => (
                <li key={f.key}>
                  <button onClick={() => say(f.kana)} aria-label={`Hear ${f.label}`}>
                    <span className="f-label">{f.label}<small>{f.hint}</small></span>
                    <span className="f-text" lang="ja">
                      {settings.show_kanji && f.kanji && <span className="f-kanji">{f.kanji}</span>}
                      <span className="f-kana">{f.kana}</span>
                      {settings.show_romaji && <span className="f-romaji">{toRomaji(f.kana)}</span>}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className="dock">
        {current && open && (
          <div className="answers">
            <button className="a-new" onClick={() => rate("again")}>Forgot</button>
            <button className="a-half" onClick={() => rate("hard")}>Hard</button>
            <button className="a-know" onClick={() => rate("good")}>Got it</button>
          </div>
        )}
        {tools}
      </div>
    </main>
  );
}
