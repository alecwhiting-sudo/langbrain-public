import { toRomaji as wk, toHiragana, isKana } from "wanakana";

// Hepburn romaji from kana, stored once so every client spells it the same way.
// Greetings where the particle は is pronounced "wa".
const SPOKEN: Record<string, string> = { こんにちは: "konnichiwa", こんばんは: "konbanwa" };

// Sounds borrowed from other languages, which the library otherwise spells clumsily.
const LOAN = {
  ふぁ: "fa", ふぃ: "fi", ふぇ: "fe", ふぉ: "fo", てぃ: "ti", でぃ: "di",
  うぃ: "wi", うぇ: "we", うぉ: "wo", ちぇ: "che", しぇ: "she", じぇ: "je",
};

export function toRomaji(kana: string): string {
  return SPOKEN[kana] ?? wk(kana, { customRomajiMapping: LOAN }).trim();
}

export function isKanaOnly(text: string): boolean {
  return isKana(text.replace(/[\s、。・〜~!?！？]/g, ""));
}

// Lets a search typed in romaji match kana.
export function romajiToHiragana(text: string): string {
  return toHiragana(text, { passRomaji: false });
}
