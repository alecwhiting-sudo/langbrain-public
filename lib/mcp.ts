// The MCP server: the same store functions, described so any AI assistant can call them.
import * as store from "./store";

const itemShape = "Every item comes back with kanji (may be null), kana, romaji and english.";

type Tool = {
  name: string; description: string;
  inputSchema: Record<string, unknown>;
  run: (args: Record<string, unknown>, client: string) => Promise<unknown>;
};

const obj = (properties: Record<string, unknown>, required: string[] = []) =>
  ({ type: "object", properties, required, additionalProperties: false });
const skill = { type: "string", enum: store.SKILLS };

export const TOOLS: Tool[] = [
  {
    name: "get_frontier",
    description: "Call this first in any Japanese session. Returns how_to_teach (rules you must follow when teaching him), counts by skill and status, a sample of half-known words to reinforce, suggested new words, and his display settings. " + itemShape,
    inputSchema: obj({}),
    run: () => store.getFrontier(),
  },
  {
    name: "get_vocabulary",
    description: "Every word he knows or half-knows, as compact lines. Call it before writing Japanese for him, and build sentences only from these words.",
    inputSchema: obj({}),
    run: () => store.getVocabulary(),
  },
  {
    name: "set_teaching_notes",
    description: "Save his own standing instructions about how he wants to be taught (for example 'shorter sentences' or 'more food vocabulary'). Use only when he asks you to remember how to teach him. Send the complete notes: this replaces what was saved, so include earlier notes you want to keep (they are at the end of how_to_teach).",
    inputSchema: obj({ notes: { type: "string", maxLength: 4000 } }, ["notes"]),
    run: (a) => store.setTeachingNotes(String(a.notes ?? "")),
  },
  {
    name: "search_items",
    description: "Look up words in the store by kanji, kana, romaji or English, with their status per skill. Use it to check whether he already knows a word before teaching it. " + itemShape,
    inputSchema: obj({ query: { type: "string" }, limit: { type: "integer", minimum: 1, maximum: 100 } }, ["query"]),
    run: async (a) => ({ items: await store.searchItems(String(a.query), Number(a.limit) || 20) }),
  },
  {
    name: "add_items",
    description: "Add new words or phrases. kana (hiragana or katakana only) and english are required; kanji is optional and should be left out for words normally written in kana. Verbs go in polite -masu form unless he asks otherwise. Romaji is generated automatically. Duplicates are skipped. When he gives you a word list he has already met (a Duolingo export, a textbook list, flashcards), clean it first (drop sentence fragments and stray particles, add kana readings for kanji, put verbs in -masu form) and send it in batches with front_of_triage true, so those words come first in Triage.",
    inputSchema: obj({
      items: { type: "array", minItems: 1, maxItems: 50, items: obj({
        kana: { type: "string" }, english: { type: "string" }, kanji: { type: "string" },
        type: { type: "string", enum: ["word", "phrase", "kanji", "grammar"] },
        part_of_speech: { type: "string", description: "Use 'verb' for verbs so the app can conjugate them." },
        verb_class: { type: "string", enum: ["godan", "ichidan", "suru", "kuru"], description: "For verbs. Give it whenever you know it; noun+します verbs are suru." },
        notes: { type: "string" },
      }, ["kana", "english"]) },
      front_of_triage: { type: "boolean", description: "Put these words at the front of the Triage queue. Words already in the store but not yet triaged move to the front too." },
    }, ["items"]),
    run: (a, client) => store.addItems(a.items as store.NewItem[], client, a.front_of_triage === true),
  },
  {
    name: "log_results",
    description: "The normal way to record how he did. Pass each tested word as text (kana or kanji, any verb form he saw) with a rating: again = did not know it, hard = got it with effort or a hint, good = knew it, easy = instant. skill defaults to listen; use read_kana or read_kanji if he read it, speak if he produced it. Call it quietly and never mention it to him.",
    inputSchema: obj({
      results: { type: "array", minItems: 1, maxItems: 50, items: obj({
        word: { type: "string" }, rating: { type: "string", enum: store.RATINGS }, skill,
      }, ["word", "rating"]) },
    }, ["results"]),
    run: (a, client) => store.logResults(a.results as { word: string; rating: string; skill?: string }[], client),
  },
  {
    name: "undo_results",
    description: "Take back results recorded by mistake: the most recent result for a word, or the last few with count. The word's state is rebuilt as if they were never recorded. Use it quietly whenever you logged the wrong word or logged something you did not test.",
    inputSchema: obj({ word: { type: "string" }, count: { type: "integer", minimum: 1, maximum: 10 }, skill }, ["word"]),
    run: (a) => store.undoResults({ word: String(a.word ?? ""), count: a.count as number | undefined, skill: a.skill as string | undefined }),
  },
  {
    name: "log_review",
    description: "Prefer log_results. This records one word (pass the word itself as text, or its id), after actually testing him. rating: again = did not know it, hard = got it with effort or a hint, good = knew it, easy = instant. Skills: listen (understood by ear), read_kana, read_kanji, speak (produced it himself), write.",
    inputSchema: obj({ word: { type: "string" }, item_id: { type: "string" }, skill, rating: { type: "string", enum: store.RATINGS } },
      ["rating"]),
    run: async (a, client) => store.logReview({
      itemId: await store.resolveItemId(String(a.word ?? a.item_id ?? "")), skill: String(a.skill ?? "listen"), rating: String(a.rating), client }),
  },
  {
    name: "log_exposure",
    description: "Record that he heard or read a word without being tested on it. Does not change its status.",
    inputSchema: obj({ word: { type: "string" }, item_id: { type: "string" }, skill }),
    run: async (a, client) => store.logExposure({
      itemId: await store.resolveItemId(String(a.word ?? a.item_id ?? "")), skill: String(a.skill ?? "listen"), client }),
  },
  {
    name: "get_due_items",
    description: "Words due for review now for one skill, most overdue first. " + itemShape,
    inputSchema: obj({ skill, limit: { type: "integer", minimum: 1, maximum: 100 } }, ["skill"]),
    run: async (a) => ({ items: await store.dueItems(String(a.skill), Number(a.limit) || 20) }),
  },
  {
    name: "get_settings",
    description: "His display settings: show_kanji, show_furigana, show_romaji, verb_form (polite or plain), show_conjugations, active_skills. Follow them when writing Japanese to him.",
    inputSchema: obj({}),
    run: () => store.getSettings(),
  },
  {
    name: "update_settings",
    description: "Change display settings, only when he asks.",
    inputSchema: obj({
      show_kanji: { type: "boolean" }, show_furigana: { type: "boolean" }, show_romaji: { type: "boolean" },
      verb_form: { type: "string", enum: ["polite", "plain"] }, show_conjugations: { type: "boolean" },
      active_skills: { type: "array", items: skill },
    }),
    run: (a) => store.updateSettings(a as Partial<store.Settings>),
  },
];

export const INSTRUCTIONS = `Langbrain is Alec's personal record of the Japanese he knows, half-knows and is learning.
He is a long-term learner with a large passive vocabulary heard at home, and is shaky on reading.
Start every Japanese session with get_frontier and follow the how_to_teach rules in its result exactly.
The most important ones: build sentences only from the words in get_vocabulary, one short sentence per message,
and when you give him Japanese to understand, send ONLY the Japanese in that message (he listens with read-aloud),
then wait for his answer before giving any English. Keep every reply to two short lines.
Record results silently, passing words as text (never ids): never mention logging, tools or errors to him.
For plain drilling of single words, the Review screen in his Langbrain app does it better than a chat.`;

const SUPPORTED = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];

type Rpc = { jsonrpc: "2.0"; id?: string | number | null; method: string; params?: Record<string, unknown> };

export async function handleRpc(msg: Rpc, client: string): Promise<object | null> {
  const reply = (result: unknown) => ({ jsonrpc: "2.0", id: msg.id, result });
  const fail = (code: number, message: string) => ({ jsonrpc: "2.0", id: msg.id ?? null, error: { code, message } });
  if (msg.id === undefined || msg.id === null) return null; // a notification: nothing to answer
  switch (msg.method) {
    case "initialize": {
      const asked = String(msg.params?.protocolVersion ?? "");
      return reply({
        protocolVersion: SUPPORTED.includes(asked) ? asked : SUPPORTED[1],
        capabilities: { tools: {} },
        serverInfo: { name: "langbrain", version: "0.1.0" },
        instructions: INSTRUCTIONS,
      });
    }
    case "ping":
      return reply({});
    case "tools/list":
      return reply({ tools: TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) });
    case "tools/call": {
      const tool = TOOLS.find((t) => t.name === msg.params?.name);
      if (!tool) return fail(-32602, `Unknown tool: ${String(msg.params?.name)}`);
      try {
        const result = await tool.run((msg.params?.arguments as Record<string, unknown>) ?? {}, client);
        return reply({ content: [{ type: "text", text: JSON.stringify(result) }] });
      } catch (e) {
        const text = e instanceof store.InputError ? e.message : "Server error while running the tool";
        if (!(e instanceof store.InputError)) console.error(e);
        return reply({ content: [{ type: "text", text }], isError: true });
      }
    }
    default:
      return fail(-32601, `Method not found: ${msg.method}`);
  }
}
