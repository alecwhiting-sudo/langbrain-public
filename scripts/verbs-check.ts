// Checks verb conjugation against answers written out by hand: npm test runs it.
// Conjugations are answers in practice, so a mistake here would teach him the wrong form.
import assert from "node:assert/strict";
import { SEED_WORDS } from "../data/seed-words";
import { SEED_WORDS_2 } from "../data/seed-words-2";
import { SEED_WORDS_3 } from "../data/seed-words-3";
import { conjugate, inferVerbClass, type VerbClass } from "../lib/verbs";

const KEYS = ["masu", "masen", "mashita", "masendeshita", "dict", "nai", "ta", "nakatta",
  "te", "teimasu", "tekudasai", "tai", "mashou", "you", "potential", "tara"];

type Word = { kanji: string; kana: string; english: string; cls?: VerbClass };
const words: Word[] = [...SEED_WORDS, ...SEED_WORDS_2, ...SEED_WORDS_3]
  .filter((w) => w[3] === "verb")
  .map(([kanji, kana, english, , cls]: [string, string, string, string, VerbClass?]) => ({ kanji, kana, english, cls }));

function verb(kana: string, kanji = "") {
  const w = words.find((x) => x.kana === kana && x.kanji === kanji);
  assert.ok(w, `${kanji || kana} is in the word lists`);
  return { kana: w.kana, kanji: w.kanji || null, english: w.english, verb_class: w.cls ?? inferVerbClass(w.kana, w.kanji || null) };
}

// Every form, in kana (or in kanji spelling when `inKanji`), written out by hand. "-" means the form is left out.
function expectForms(kana: string, kanji: string, expected: string, inKanji = false) {
  const forms = conjugate(verb(kana, kanji));
  assert.ok(forms, `${kanji || kana} conjugates`);
  const got = Object.fromEntries(forms.map((f) => [f.key, inKanji ? f.kanji : f.kana]));
  const want = expected.trim().split(/\s+/);
  assert.equal(want.length, KEYS.length, `${kanji || kana}: test table has every form`);
  KEYS.forEach((key, i) => {
    const w = want[i] === "-" ? undefined : want[i];
    assert.equal(got[key], w, `${kanji || kana} ${key}`);
  });
}

// One verb for every godan ending, both ichidan kinds, する, 来る, and the irregular ones.
// Order: masu masen mashita masendeshita | dict nai ta nakatta | te teimasu tekudasai | tai mashou you potential tara
expectForms("かきます", "書きます", `かきます かきません かきました かきませんでした かく かかない かいた かかなかった
  かいて かいています かいてください かきたい かきましょう かこう かける かいたら`);
expectForms("およぎます", "泳ぎます", `およぎます およぎません およぎました およぎませんでした およぐ およがない およいだ およがなかった
  およいで およいでいます およいでください およぎたい およぎましょう およごう およげる およいだら`);
expectForms("はなします", "話します", `はなします はなしません はなしました はなしませんでした はなす はなさない はなした はなさなかった
  はなして はなしています はなしてください はなしたい はなしましょう はなそう はなせる はなしたら`);
expectForms("まちます", "待ちます", `まちます まちません まちました まちませんでした まつ またない まった またなかった
  まって まっています まってください まちたい まちましょう まとう まてる まったら`);
expectForms("しにます", "死にます", `しにます しにません しにました しにませんでした しぬ しなない しんだ しななかった
  しんで しんでいます しんでください しにたい しにましょう しのう しねる しんだら`);
expectForms("あそびます", "遊びます", `あそびます あそびません あそびました あそびませんでした あそぶ あそばない あそんだ あそばなかった
  あそんで あそんでいます あそんでください あそびたい あそびましょう あそぼう あそべる あそんだら`);
expectForms("よみます", "読みます", `よみます よみません よみました よみませんでした よむ よまない よんだ よまなかった
  よんで よんでいます よんでください よみたい よみましょう よもう よめる よんだら`);
expectForms("かえります", "帰ります", `かえります かえりません かえりました かえりませんでした かえる かえらない かえった かえらなかった
  かえって かえっています かえってください かえりたい かえりましょう かえろう かえれる かえったら`);
expectForms("かいます", "買います", `かいます かいません かいました かいませんでした かう かわない かった かわなかった
  かって かっています かってください かいたい かいましょう かおう かえる かったら`);
expectForms("いきます", "行きます", `いきます いきません いきました いきませんでした いく いかない いった いかなかった
  いって いっています いってください いきたい いきましょう いこう いける いったら`);
expectForms("いきます", "行きます", `行きます 行きません 行きました 行きませんでした 行く 行かない 行った 行かなかった
  行って 行っています 行ってください 行きたい 行きましょう 行こう 行ける 行ったら`, true);
expectForms("たべます", "食べます", `たべます たべません たべました たべませんでした たべる たべない たべた たべなかった
  たべて たべています たべてください たべたい たべましょう たべよう たべられる たべたら`);
expectForms("みます", "見ます", `みます みません みました みませんでした みる みない みた みなかった
  みて みています みてください みたい みましょう みよう みられる みたら`);
expectForms("します", "", `します しません しました しませんでした する しない した しなかった
  して しています してください したい しましょう しよう できる したら`);
expectForms("べんきょうします", "勉強します", `勉強します 勉強しません 勉強しました 勉強しませんでした 勉強する 勉強しない 勉強した 勉強しなかった
  勉強して 勉強しています 勉強してください 勉強したい 勉強しましょう 勉強しよう 勉強できる 勉強したら`, true);
expectForms("きます", "来ます", `きます きません きました きませんでした くる こない きた こなかった
  きて きています きてください きたい きましょう こよう こられる きたら`);
expectForms("きます", "来ます", `来ます 来ません 来ました 来ませんでした 来る 来ない 来た 来なかった
  来て 来ています 来てください 来たい 来ましょう 来よう 来られる 来たら`, true);
expectForms("もってきます", "持ってきます", `もってきます もってきません もってきました もってきませんでした もってくる もってこない もってきた もってこなかった
  もってきて もってきています もってきてください もってきたい もってきましょう もってこよう もってこられる もってきたら`);
expectForms("つれていきます", "連れて行きます", `つれていきます つれていきません つれていきました つれていきませんでした つれていく つれていかない つれていった つれていかなかった
  つれていって つれていっています つれていってください つれていきたい つれていきましょう つれていこう つれていける つれていったら`);
// ある: negative is ない, and it has no "doing now", requests, wishes or "can".
expectForms("あります", "", `あります ありません ありました ありませんでした ある ない あった なかった
  あって - - - - - - あったら`);
// Things that happen by themselves: no "can", "please", "want to" or "let's".
expectForms("はれます", "晴れます", `はれます はれません はれました はれませんでした はれる はれない はれた はれなかった
  はれて はれています - - - - - はれたら`);
expectForms("あきます", "開きます", `あきます あきません あきました あきませんでした あく あかない あいた あかなかった
  あいて あいています - - - - - あいたら`);
expectForms("できます", "", `できます できません できました できませんでした できる できない できた できなかった
  できて できています - - - - - できたら`);

// Verbs that look like the other type. Getting the type wrong breaks every form.
const GODAN_LOOKALIKES: [string, string][] = [["帰ります", "かえります"], ["入ります", "はいります"],
  ["走ります", "はしります"], ["知ります", "しります"], ["切ります", "きります"], ["要ります", "いります"],
  ["置きます", "おきます"], ["着きます", "つきます"]];
const ICHIDAN_LOOKALIKES: [string, string][] = [["見ます", "みます"], ["起きます", "おきます"], ["着ます", "きます"],
  ["借ります", "かります"], ["降ります", "おります"], ["足ります", "たります"], ["浴びます", "あびます"],
  ["落ちます", "おちます"], ["信じます", "しんじます"], ["感じます", "かんじます"], ["", "います"], ["", "できます"]];
for (const [kanji, kana] of GODAN_LOOKALIKES) assert.equal(verb(kana, kanji).verb_class, "godan", `${kanji || kana} is godan`);
for (const [kanji, kana] of ICHIDAN_LOOKALIKES) assert.equal(verb(kana, kanji).verb_class, "ichidan", `${kanji || kana} is ichidan`);

// Every verb in the word lists: it has a type, every form is built, and the kanji spelling
// of each form ends exactly like the kana spelling.
const U_ROW = "うくぐすつぬぶむる";
for (const w of words) {
  const v = verb(w.kana, w.kanji);
  const name = w.kanji || w.kana;
  assert.ok(v.verb_class, `${name} has a verb type`);
  const forms = conjugate(v);
  assert.ok(forms, `${name} conjugates`);
  const get = (k: string) => forms.find((f) => f.key === k);
  for (const k of ["masu", "masen", "mashita", "masendeshita", "dict", "nai", "ta", "nakatta", "te", "tara"]) {
    assert.ok(get(k), `${name} has ${k}`);
  }
  assert.ok(U_ROW.includes(get("dict")!.kana.at(-1)!), `${name} plain form ends in a u-sound`);
  assert.ok(get("nai")!.kana.endsWith("ない"), `${name} negative ends in ない`);
  assert.ok(/[てで]$/.test(get("te")!.kana), `${name} te-form ends in て or で`);
  assert.ok(/[ただ]$/.test(get("ta")!.kana), `${name} past ends in た or だ`);
  if (v.kanji) {
    const gap = v.kana.length - v.kanji.length;
    for (const f of forms) {
      assert.ok(f.kanji, `${name} ${f.key} has a kanji spelling`);
      assert.equal(f.kana.length - f.kanji.length, gap, `${name} ${f.key}: ${f.kanji} matches ${f.kana}`);
      assert.equal(f.kana.at(-1), f.kanji.at(-1), `${name} ${f.key}: ${f.kanji} ends like ${f.kana}`);
    }
  }
}

console.log(`verb check passed: ${words.length} verbs`);
