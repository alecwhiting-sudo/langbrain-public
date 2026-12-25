"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { toRomaji } from "@/lib/romaji";
import { conjugate } from "@/lib/verbs";
import { keepAudioAwake, speak } from "@/lib/speech";
import { SilentTip } from "../silent-tip";

type Item = {
  id: string; kanji: string | null; kana: string; romaji: string; english: string; verb_class: string | null;
};
type Settings = {
  show_kanji: boolean; show_romaji: boolean; verb_form: "polite" | "plain"; show_conjugations: boolean;
};

export function Triage() {
  const [queue, setQueue] = useState<Item[]>([]);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [settings, setSettings] = useState<Settings>({
    show_kanji: false, show_romaji: true, verb_form: "polite", show_conjugations: false,
  });
  const [revealed, setRevealed] = useState(false);
  const [soundTrouble, setSoundTrouble] = useState(false);
  // The first tap on Hear it also keeps the phone's audio awake, so later words are not clipped.
  const say = (text: string) => {
    keepAudioAwake(true);
    speak(text, () => setSoundTrouble(true), () => setSoundTrouble(false));
  };
  useEffect(() => () => keepAudioAwake(false), []);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef(Promise.resolve());

  const load = useCallback(async () => {
    const r = await fetch("/api/triage", { cache: "no-store" });
    if (!r.ok) { setError("Could not load words. Check your connection and try again."); return; }
    const d = await r.json();
    setQueue(d.items); setProgress(d.progress); setSettings(d.settings); setLoaded(true); setError("");
  }, []);

  // Load the first batch when the screen opens.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  const current = queue[0];

  // Answers are sent in order in the background so the next word appears instantly.
  function answer(a: "know" | "half" | "new") {
    if (!current) return;
    const id = current.id;
    pending.current = pending.current
      .then(() => fetch("/api/triage", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ item_id: id, answer: a }),
      }))
      .then((r) => { if (!r.ok) throw new Error(); })
      .catch(() => setError("An answer did not save. Reload to carry on from the last saved word."));
    setRevealed(false);
    setProgress((p) => ({ ...p, done: p.done + 1 }));
    const rest = queue.slice(1);
    setQueue(rest);
    window.scrollTo({ top: 0 });
    if (rest.length === 0) pending.current.then(load);
  }

  async function undo() {
    await pending.current;
    await fetch("/api/triage", { method: "DELETE" });
    setRevealed(false);
    await load();
  }

  async function change(patch: Partial<Settings>) {
    setSettings({ ...settings, ...patch });
    await fetch("/api/settings", {
      method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(patch),
    });
  }

  const pct = progress.total ? Math.round((progress.done / progress.total) * 100) : 0;

  // Verbs are stored in polite form; the plain form and the other forms are worked out here.
  const forms = current ? conjugate(current) : null;
  const plain = forms?.find((f) => f.key === "dict");
  const usePlain = settings.verb_form === "plain" && !!plain;
  const head = current && {
    kana: usePlain ? plain!.kana : current.kana,
    kanji: usePlain ? plain!.kanji : current.kanji,
    romaji: usePlain ? toRomaji(plain!.kana) : current.romaji,
  };
  const showRomaji = settings.show_romaji || revealed;

  return (
    <main className="page">
      <div className="bar">
        <Link className="home" href="/">← Home</Link>
        <div className="track"><i style={{ width: `${pct}%` }} /></div>
        <span>{progress.done} / {progress.total}</span>
      </div>

      {error && <p className="lead" role="alert" style={{ marginTop: 16 }}>{error}</p>}

      {current && head ? (
        <div className="word">
          <div className={`kanji${settings.show_kanji ? " on" : ""}`} lang="ja">
            {settings.show_kanji ? head.kanji ?? "" : ""}
          </div>
          <div className="kana" lang="ja">{head.kana}</div>
          {/* With romaji off it stays hidden until you check the answer. */}
          <div className="romaji">{showRomaji ? head.romaji : ""}</div>
          <button className="play" onClick={() => say(head.kana)}>▶ Hear it</button>
          {soundTrouble && (
            <p className="sound-note" role="status">No sound came out. Check the volume and the silent switch, then try ▶ again.</p>
          )}
          <SilentTip />
          <button className={`english${revealed ? " shown" : ""}`} onClick={() => setRevealed(true)}>
            {revealed ? current.english : "Tap for English"}
          </button>

          {settings.show_conjugations && forms && (
            <ul className="forms" aria-label="Verb forms">
              {forms.map((f) => (
                <li key={f.key}>
                  <button onClick={() => say(f.kana)} aria-label={`Hear ${f.label}`}>
                    <span className="f-label">{f.label}<small>{revealed ? f.hint : ""}</small></span>
                    <span className="f-text" lang="ja">
                      {settings.show_kanji && f.kanji && <span className="f-kanji">{f.kanji}</span>}
                      <span className="f-kana">{f.kana}</span>
                      {showRomaji && <span className="f-romaji">{toRomaji(f.kana)}</span>}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <div className="word">
          <div className="kana" lang="ja">{loaded ? "おわり" : "…"}</div>
          {loaded && <p className="lead">Every word has a verdict. Nothing left to sort.</p>}
          {loaded && <OwnWords />}
        </div>
      )}
      {current && progress.done < 10 && <OwnWords />}

      <div className="dock">
        {current && (
          <div className="answers">
            <button className="a-new" onClick={() => answer("new")}>New</button>
            <button className="a-half" onClick={() => answer("half")}>Half-know</button>
            <button className="a-know" onClick={() => answer("know")}>Know</button>
          </div>
        )}
        <div className="tools">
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
          <button className="undo" onClick={undo} disabled={progress.done === 0}>↩︎ Undo</button>
        </div>
      </div>
    </main>
  );
}

// New installs start with a small starter list. Words the learner has already met come in through an AI assistant.
function OwnWords() {
  return (
    <p className="own-words">
      Starter list only. To add your own words (a Duolingo export, a textbook list, flashcards), paste them into
      Claude with Langbrain connected and ask it to add them to the front of Triage.
    </p>
  );
}
