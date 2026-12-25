// Quick end-to-end check of the store against an in-memory database: npm test
process.env.LANGBRAIN_LOCAL_DB = "memory";
import assert from "node:assert/strict";

async function main() {
  const store = await import("../lib/store");
  const { handleRpc } = await import("../lib/mcp");

  const first = await store.triageNext(5);
  assert.equal(first.items.length, 5);
  assert.equal(first.items[0].kana, "わたし");
  assert.equal(first.items[0].romaji, "watashi");
  assert.equal(first.progress.total, 209, "a new install starts with the starter list only");

  const [a, b, c] = first.items;
  await store.triageAnswer(a.id, "know");
  await store.triageAnswer(b.id, "half");
  await store.triageAnswer(c.id, "new");
  let f = await store.getFrontier();
  assert.deepEqual(f.by_skill.listen, { half_known: 1, known: 1, new: 1 });
  assert.equal(f.suggested_new[0].id, c.id);

  const undone = await store.triageUndo();
  assert.equal(undone.undone?.id, c.id);
  assert.equal((await store.triageNext(1)).items[0].id, c.id);

  const add = await store.addItems([
    { kana: "しんかんせん", kanji: "新幹線", english: "bullet train" },
    { kana: "わたし", kanji: "私", english: "I" },
    { kana: "abc", english: "bad" },
    { kana: "ねこ", english: "" },
  ], "test");
  assert.equal(add.added.length, 1);
  assert.equal(add.added[0].romaji, "shinkansen");
  assert.equal(add.skipped.length, 3);

  for (const q of ["bijutsukan", "美術館", "art museum", "びじゅつ"]) {
    const hits = await store.searchItems(q);
    assert.equal(hits[0]?.english, "art museum", `search "${q}"`);
  }

  const r = await store.logReview({ itemId: add.added[0].id, skill: "speak", rating: "good", client: "test" });
  assert.ok(r.due_at);
  await store.logExposure({ itemId: add.added[0].id, skill: "listen", client: "test" });
  await assert.rejects(store.logReview({ itemId: a.id, skill: "juggle", rating: "good", client: "t" }));

  const s = await store.updateSettings({ show_kanji: true, verb_form: "plain", show_conjugations: true });
  assert.equal(s.show_kanji, true);
  assert.equal(s.verb_form, "plain");
  assert.equal(s.show_conjugations, true);
  await assert.rejects(store.updateSettings({ verb_form: "rude" as never }));

  const { conjugate, plainForm } = await import("../lib/verbs");
  const [iku] = await store.searchItems("いきます");
  assert.equal(iku.verb_class, "godan");
  assert.deepEqual(plainForm(iku), { kana: "いく", kanji: "行く" });
  const forms = Object.fromEntries(conjugate(iku)!.map((f) => [f.key, f.kanji]));
  assert.equal(forms.te, "行って");
  assert.equal(forms.nakatta, "行かなかった");
  assert.equal(forms.potential, "行ける");
  const [taberu] = await store.searchItems("たべます");
  assert.equal(conjugate(taberu)!.find((f) => f.key === "tekudasai")!.kana, "たべてください");
  const [neko] = await store.searchItems("ねこ");
  assert.equal(conjugate(neko), null);
  const study = await store.addItems([
    { kana: "ざんぎょうします", kanji: "残業します", english: "to work overtime", part_of_speech: "verb", verb_class: "suru" },
    { kana: "みがきます", kanji: "磨きます", english: "to brush, to polish", part_of_speech: "verb" },
  ], "test");
  assert.equal(plainForm(study.added[0])!.kanji, "残業する");
  assert.equal(study.added[1].verb_class, "godan");
  assert.equal(conjugate(study.added[1])!.find((f) => f.key === "te")!.kanji, "磨いて");

  // a list the learner has already met goes to the front of Triage; an untriaged word already there moves up
  const queue = (await store.triageNext(1000)).items;
  const late = queue[queue.length - 1];
  const front = await store.addItems([
    { kana: "ぺんぎん", english: "penguin" },
    { kana: late.kana, kanji: late.kanji ?? undefined, english: late.english },
    { kana: "わたし", kanji: "私", english: "I" },
  ], "test", true);
  assert.equal(front.added.length, 1);
  assert.deepEqual((front as { moved_to_front: string[] }).moved_to_front, [late.kana]);
  assert.equal(front.skipped.length, 1, "a word already triaged stays where it is");
  const firstTwo = (await store.triageNext(2)).items.map((i) => i.kana).sort();
  assert.deepEqual(firstTwo, ["ぺんぎん", late.kana].sort());

  const init = await handleRpc({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } }, "t");
  assert.ok(JSON.stringify(init).includes("langbrain"));
  const list = (await handleRpc({ jsonrpc: "2.0", id: 2, method: "tools/list" }, "t")) as { result: { tools: unknown[] } };
  assert.equal(list.result.tools.length, 12);

  // undo: a wrongly recorded result disappears and the earlier state comes back
  const before = (await store.searchItems("ねこ"))[0].statuses;
  await store.logResults([{ word: "ねこ", rating: "again" }, { word: "ねこ", rating: "again" }], "test");
  assert.deepEqual(await store.undoResults({ word: "猫", count: 2 }), { undone: 2 });
  assert.deepEqual((await store.searchItems("ねこ"))[0].statuses, before);
  // words as text work in the single-word tools too, in plain form
  const viaWord = await handleRpc({ jsonrpc: "2.0", id: 9, method: "tools/call", params: { name: "log_review", arguments: { word: "飲む", rating: "good" } } }, "t");
  assert.ok(!JSON.stringify(viaWord).includes("isError"));
  // vocabulary follows the chosen verb form
  await store.updateSettings({ verb_form: "plain" });
  assert.ok((await store.getVocabulary()).known.concat((await store.getVocabulary()).half_known).some((l) => l.startsWith("のむ|飲む|")));
  await store.updateSettings({ verb_form: "polite" });
  assert.ok((await store.getVocabulary()).known.concat((await store.getVocabulary()).half_known).some((l) => l.startsWith("のみます|飲みます|")));
  // review queue and its undo: age the records by two days so a half-known word is due
  const { query } = await import("../lib/db");
  await query("update review_events set created_at = created_at - interval '2 days'");
  const target = (await store.searchItems("あなた"))[0];
  await store.logReview({ itemId: target.id, skill: "listen", rating: "good", client: "review" });
  await store.undoLast("review");
  const rq = await store.reviewNext();
  assert.ok(rq.counts.due > 0);
  assert.ok(rq.items.some((i) => i.id === target.id));
  await store.logReview({ itemId: target.id, skill: "listen", rating: "good", client: "review" });
  assert.ok(!(await store.reviewNext()).items.some((i) => i.id === target.id));
  assert.equal((await store.undoLast("review")).undone?.id, target.id);
  assert.ok((await store.reviewNext()).items.some((i) => i.id === target.id));
  const batch = await store.logResults([
    { word: "行く", rating: "good" }, { word: "たべます", rating: "hard", skill: "speak" },
    { word: "ねこ", rating: "easy" }, { word: "zzz", rating: "good" }, { word: "いぬ", rating: "superb" },
  ], "test");
  assert.deepEqual(batch, { logged: 3, not_recorded: ["zzz", "いぬ"] });
  assert.ok(f.how_to_teach.includes("ONLY one Japanese sentence"));
  await store.setTeachingNotes("  More food words please.  ");
  assert.ok((await store.getFrontier()).how_to_teach.endsWith("More food words please."));
  const vocab = await store.getVocabulary();
  assert.ok(vocab.known.includes("わたし|私|I, me"));
  assert.ok(vocab.half_known.some((l) => l.startsWith("あなた|")));
  const call = await handleRpc({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "search_items", arguments: { query: "tomodachi" } } }, "t");
  assert.ok(JSON.stringify(call).includes("friend"));
  assert.equal(await handleRpc({ jsonrpc: "2.0", method: "notifications/initialized" }, "t"), null);

  // English to Japanese: only words known by ear come up, they are saved as speak, and listen is untouched
  assert.equal((await store.getSettings()).review_direction, "ja_en");
  await assert.rejects(store.updateSettings({ review_direction: "sideways" as never }));
  await store.updateSettings({ review_direction: "en_ja" });
  const say = await store.reviewNext();
  assert.equal(say.direction, "en_ja");
  assert.ok(say.items.every((i) => i.skill === "speak"));
  assert.ok(say.items.length > 0);
  const watashi = say.items.find((i) => i.kana === "わたし");
  assert.ok(watashi, "a word known by ear is ready to say");
  assert.ok(!say.items.some((i) => i.id === c.id), "a word marked New is not asked for in Japanese");
  const listenBefore = (await store.searchItems("わたし"))[0].statuses?.listen;
  await store.logReview({ itemId: watashi.id, skill: "speak", rating: "good", client: "review" });
  assert.ok(!(await store.reviewNext()).items.some((i) => i.id === watashi.id));
  assert.equal((await store.searchItems("わたし"))[0].statuses?.listen, listenBefore);
  assert.ok((await store.reviewNext(20, "ja_en")).items.every((i) => i.skill === "listen"));
  assert.equal((await store.undoLast("review")).undone?.id, watashi.id);
  assert.ok((await store.reviewNext()).items.some((i) => i.id === watashi.id));
  await store.updateSettings({ review_direction: "ja_en" });

  // Focus: verbs only, or everything except verbs
  await assert.rejects(store.updateSettings({ review_focus: "nouns" as never }));
  const isVerb = (i: { part_of_speech: string | null; verb_class: string | null }) => i.part_of_speech === "verb" || !!i.verb_class;
  await store.triageAnswer((await store.searchItems("たべます"))[0].id, "know");
  await store.triageAnswer((await store.searchItems("のみます"))[0].id, "new");
  const verbsSay = await store.reviewNext(20, "en_ja", "verbs");
  assert.ok(verbsSay.items.length > 0 && verbsSay.items.every(isVerb), "verbs only gives only verbs");
  const verbsHear = await store.reviewNext(20, "ja_en", "verbs");
  assert.ok(verbsHear.items.some((i) => i.kana === "のみます") && verbsHear.items.every(isVerb));
  const others = await store.reviewNext(20, "en_ja", "other");
  assert.ok(others.items.length > 0 && !others.items.some(isVerb), "no verbs gives no verbs");
  // Both ways: words from both directions, each word at most once, each saved against its own direction
  await query("update skill_states set due_at = due_at - interval '60 days' where due_at is not null");
  const both = await store.reviewNext(20, "mix");
  assert.deepEqual(new Set(both.items.map((i) => i.skill)), new Set(["listen", "speak"]));
  assert.equal(new Set(both.items.map((i) => i.id)).size, both.items.length);
  await store.updateSettings({ review_direction: "mix", review_focus: "verbs" });
  const saved = await store.reviewNext();
  assert.equal(saved.direction, "mix");
  assert.equal(saved.focus, "verbs");
  assert.ok(saved.items.every(isVerb));
  await store.updateSettings({ review_direction: "ja_en", review_focus: "all" });

  f = await store.getFrontier();
  // Lessons are a fixed size: never more than asked, at most half new words, each word once
  for (const size of [10, 20, 30]) {
    for (const dir of ["ja_en", "en_ja", "mix"] as const) {
      const lesson = await store.reviewNext(size, dir);
      assert.ok(lesson.items.length <= size, `lesson ${dir} ${size} fits`);
      assert.ok(lesson.items.filter((i) => i.status === "new").length <= Math.ceil(size / 2), `lesson ${dir} ${size} new cap`);
      assert.equal(new Set(lesson.items.map((i) => i.id)).size, lesson.items.length);
    }
  }
  assert.equal((await store.reviewNext(3, "mix")).items.length <= 3, true);

  // Progress: replaying the log to "now" gives the current record; before the first answer, nothing
  const fr = await store.getFrontier();
  const prog = await store.progressAt([new Date(0), new Date(Date.now() + 60_000)]);
  for (const skill of ["listen", "speak"] as const) {
    const live = fr.by_skill[skill] ?? {};
    assert.deepEqual(prog.now.counts[skill], { known: live.known ?? 0, half_known: live.half_known ?? 0, new: live.new ?? 0 }, `${skill} now`);
    const total = (live.known ?? 0) + (live.half_known ?? 0) + (live.new ?? 0);
    assert.deepEqual(prog.moments[0].counts[skill], { known: 0, half_known: 0, new: 0 });
    assert.equal(prog.moments[0].changes[skill].started, total, `${skill}: everything started since the beginning`);
    const practisedKnown = prog.moments[0].changes[skill].became_known;
    assert.ok(practisedKnown <= prog.now.counts[skill].known, "learned words are at most the known words");
    assert.deepEqual(prog.moments[1].counts[skill], prog.now.counts[skill]);
    assert.deepEqual(prog.moments[1].changes[skill], { became_known: 0, became_half_known: 0, slipped: 0, started: 0 });
  }
  assert.ok(prog.moments[0].answers > 0 && prog.moments[0].got_it <= prog.moments[0].answers);
  assert.equal(prog.moments[1].answers, 0);
  // A word that was half-known and is now known shows up as "became known"
  const climb = (await store.searchItems("あなた"))[0];
  const beforeClimb = new Date();
  await new Promise((r) => setTimeout(r, 5));
  await store.logReview({ itemId: climb.id, skill: "listen", rating: "easy", client: "triage" });
  let moved = await store.progressAt([beforeClimb]);
  assert.equal(moved.moments[0].changes.listen.became_known, 0, "a triage verdict alone is not learning");
  await store.undoResults({ word: "あなた", skill: "listen" });
  for (const rating of ["good", "good", "good"]) await store.logReview({ itemId: climb.id, skill: "listen", rating, client: "review" });
  moved = await store.progressAt([beforeClimb, new Date(0)]);
  const climbed = (await store.searchItems("あなた"))[0].statuses?.listen;
  assert.equal(climbed, "known");
  assert.equal(moved.moments[0].changes.listen.became_known, 1, "practised to known counts as learned");
  assert.ok(moved.moments[1].changes.listen.became_known >= 1, "longer periods include shorter ones");
  await store.undoResults({ word: "あなた", skill: "listen", count: 3 });
  await assert.rejects(store.progressAt([new Date("nonsense")]));

  const home = await store.homeSummary();
  assert.deepEqual(home, { total_items: f.total_items, not_yet_triaged: f.not_yet_triaged, due_for_review: f.due_for_review, by_skill: f.by_skill });
  console.log("smoke test passed:", { items: f.total_items, by_skill: f.by_skill });
}
main().catch((e) => { console.error(e); process.exit(1); });
