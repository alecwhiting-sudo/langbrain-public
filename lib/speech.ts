// Speaks Japanese with the phone's or computer's own voice. Browser only.
// Written round the ways this goes quiet on iPhone Safari:
// - cancelling and then speaking at once can drop the new word, so only cancel when something is playing;
// - speech can be left paused after the app was in the background, so resume first;
// - an utterance with nothing holding on to it can be thrown away mid-word, so keep it.
// If the voice has not started after a couple of seconds, or reports an error, `onProblem` is called
// so the screen can say so and show the word, instead of failing silently.
// (If the voice starts but nothing is heard, the sound is off on the device: volume or silent mode.)
//
// On iPhone the silent switch can mute this voice even while it reports that it is speaking; a recorded
// clip still plays. Inside each tap we therefore ask Safari to treat the page's sound as media playback
// (navigator.audioSession, Safari 17+) and play a tiny silent clip first. Reports differ on whether this
// unmutes the voice in silent mode, so the screens also remind iPhone users about the switch.
// Side effect: like any media, it can pause music or a podcast playing in another app.

let current: SpeechSynthesisUtterance | null = null;
let voice: SpeechSynthesisVoice | null = null;
let watch: ReturnType<typeof setTimeout> | null = null;

function pickVoice() {
  const voices = window.speechSynthesis.getVoices();
  const ja = voices.filter((v) => v.lang.replace("_", "-").toLowerCase().startsWith("ja"));
  // Apple's standard Japanese voices sound most natural; Apple also ships character voices
  // (Eddy, Grandma, ...) that are fine but odd for learning. Then the device's default, then any
  // voice installed on the device, which starts faster and works offline.
  const preferred = ["Kyoko", "O-ren", "Otoya", "Hattori"];
  voice = preferred.map((name) => ja.find((v) => v.name.startsWith(name))).find(Boolean)
    ?? ja.find((v) => v.default) ?? ja.find((v) => v.localService) ?? ja[0] ?? null;
}

// iPhone and iPad (iPads report themselves as a Mac with a touch screen).
export function isAppleTouch() {
  if (typeof navigator === "undefined") return false;
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
}

// Silence as a tiny WAV file: 8,000 samples a second, 8-bit, one channel.
function silentWav(seconds = 0.05) {
  const samples = Math.round(8000 * seconds);
  const bytes = new Uint8Array(44 + samples);
  const view = new DataView(bytes.buffer);
  const text = (at: number, t: string) => [...t].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF"); view.setUint32(4, 36 + samples, true); text(8, "WAVE");
  text(12, "fmt "); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, 8000, true); view.setUint32(28, 8000, true); view.setUint16(32, 1, true); view.setUint16(34, 8, true);
  text(36, "data"); view.setUint32(40, samples, true);
  bytes.fill(128, 44); // 128 is silence for 8-bit sound
  return `data:audio/wav;base64,${btoa(String.fromCharCode(...bytes))}`;
}

let silence: HTMLAudioElement | null = null;
let awake: HTMLAudioElement | null = null;

// When sound starts from nothing, an iPhone takes a moment to wake its audio output, and the first
// syllable gets cut off (worse with Bluetooth headphones). Playing silence on a loop during practice
// keeps the output awake. Start it from a tap; stop it when practice ends.
// iOS may show the page in Now Playing on the lock screen while it runs.
export function keepAudioAwake(on: boolean) {
  if (!isAppleTouch()) return;
  try {
    if (on) {
      if (!awake) { awake = new Audio(silentWav(1)); awake.loop = true; }
      if (awake.paused) void awake.play().catch(() => {});
    } else if (awake && !awake.paused) {
      awake.pause();
    }
  } catch { /* carry on without it */ }
}

// Must run inside the tap, before speaking.
function wakeAudio() {
  if (!isAppleTouch()) return;
  try {
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    if (session && session.type !== "playback") session.type = "playback";
  } catch { /* not supported: carry on */ }
  // While the loop is running the output is already awake; otherwise give it a short silent clip.
  if (awake && !awake.paused) return;
  try {
    silence ??= new Audio(silentWav());
    silence.currentTime = 0;
    void silence.play().catch(() => {});
  } catch { /* carry on: speech may still work */ }
}

export function speechAvailable() {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

if (speechAvailable()) {
  pickVoice();
  window.speechSynthesis.addEventListener?.("voiceschanged", pickVoice);
}

export function speak(text: string, onProblem?: () => void, onStart?: () => void) {
  if (!text) return;
  if (!speechAvailable()) { onProblem?.(); return; }
  const synth = window.speechSynthesis;
  if (watch) { clearTimeout(watch); watch = null; }
  if (synth.speaking || synth.pending) synth.cancel();
  if (!voice) pickVoice();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "ja-JP";
  if (voice) u.voice = voice;
  u.rate = 0.9;
  let started = false;
  u.onstart = () => { started = true; onStart?.(); };
  u.onend = () => {
    if (current === u) current = null;
    // Some engines report "finished" without ever starting when they could not speak at all.
    if (!started) { if (watch) { clearTimeout(watch); watch = null; } onProblem?.(); }
  };
  u.onerror = (e) => {
    if (current === u) current = null;
    // Being cut off by the next word is not a problem.
    if (e.error !== "interrupted" && e.error !== "canceled") onProblem?.();
  };
  current = u;
  wakeAudio();
  synth.resume();
  synth.speak(u);
  watch = setTimeout(() => {
    watch = null;
    if (current === u && !started && !synth.speaking) onProblem?.();
  }, 2500);
}
