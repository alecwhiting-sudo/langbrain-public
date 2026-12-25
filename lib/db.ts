// One door to the database.
// With DATABASE_URL set (Neon, or any Postgres) it uses that.
// Without it, it runs a local Postgres-in-a-file so the app works with no setup.
import { SCHEMA } from "./schema";
import { SEED_WORDS } from "@/data/seed-words";
import { toRomaji } from "./romaji";
import { inferVerbClass, type VerbClass } from "./verbs";

type Row = Record<string, unknown>;
type Runner = {
  query: (sql: string, params?: unknown[]) => Promise<{ rows: Row[] }>;
  exec: (sql: string) => Promise<void>;
};

const globalForDb = globalThis as unknown as { __langbrainDb?: Promise<Runner> };

// If the database was connected with a name prefix (for example STORAGE_DATABASE_URL), find it anyway.
function prefixedUrl(): string | undefined {
  for (const suffix of ["_DATABASE_URL", "_POSTGRES_URL", "_DATABASE_URL_UNPOOLED"]) {
    const name = Object.keys(process.env).sort().find((k) => k.endsWith(suffix));
    const value = name && process.env[name];
    if (value && /^postgres(ql)?:\/\//.test(value)) return value;
  }
}

async function connect(): Promise<Runner> {
  let runner: Runner;
  // Vercel's database integrations use one of these names.
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL || process.env.DATABASE_URL_UNPOOLED || prefixedUrl();
  if (url) {
    const { Pool } = await import("pg");
    const pool = new Pool({ connectionString: url, max: 3 });
    runner = {
      query: async (sql, params) => ({ rows: (await pool.query(sql, params)).rows }),
      exec: async (sql) => void (await pool.query(sql)),
    };
  } else {
    if (process.env.VERCEL) {
      throw new Error("No database is connected: DATABASE_URL is missing. In Vercel, create a Neon database under Storage, connect it to this project, then redeploy.");
    }
    const { PGlite } = await import("@electric-sql/pglite");
    const dir = process.env.LANGBRAIN_LOCAL_DB ?? ".data/pglite";
    // PGlite only creates the last folder, so make sure the ones above it exist (fresh clone).
    if (dir !== "memory") {
      const { mkdirSync } = await import("node:fs");
      const { dirname } = await import("node:path");
      mkdirSync(dirname(dir), { recursive: true });
    }
    const lite = new PGlite(dir === "memory" ? undefined : dir);
    runner = {
      query: async (sql, params) => ({ rows: (await lite.query(sql, params)).rows as Row[] }),
      exec: async (sql) => void (await lite.exec(sql)),
    };
  }
  await runner.exec(SCHEMA);
  await loadSeedWords(runner);
  await fillVerbClasses(runner);
  return runner;
}

// Loads the built-in word lists. When a new batch is added to the code, raise SEED_VERSION:
// the next start adds the new words to the live database and leaves everything else untouched.
const SEED_VERSION = 3;

async function loadSeedWords(runner: Runner) {
  const { rows } = await runner.query("select seed_version from settings where id = 1");
  if ((rows[0].seed_version as number) >= SEED_VERSION) return;
  // A new install starts with the 209-word starter list only, so the app works at once; learners then add
  // their own words (add_items with front_of_triage gives rank 0, so they come first in Triage).
  // The rank decides triage order: 1 to 209 in list order.
  // Older versions also loaded SEED_WORDS_2 (510 more words, still used by the conjugation check) and
  // Alec's own Duolingo words (now in context/); databases that already have them keep them.
  const general = SEED_WORDS.map((w: [string, string, string, string, VerbClass?], i) => ({ w, rank: i + 1, source: "seed" }));
  const values: unknown[] = [];
  const tuples = general.map(({ w: [kanji, kana, english, pos, cls], rank, source }, i) => {
    const verbClass = cls ?? (pos === "verb" ? inferVerbClass(kana, kanji || null) : null);
    values.push(kanji || null, kana, toRomaji(kana), english, pos, rank, verbClass, source);
    const b = i * 8;
    return `($${b + 1},$${b + 2},$${b + 3},$${b + 4},$${b + 5},$${b + 6},$${b + 7},$${b + 8})`;
  });
  await runner.query(
    `insert into items (kanji, kana, romaji, english, part_of_speech, frequency_rank, verb_class, first_source)
     values ${tuples.join(",")} on conflict do nothing`,
    values,
  );
  await runner.query("update settings set seed_version = $1 where id = 1", [SEED_VERSION]);
}

// Gives every verb that lacks one a verb class. Only touches rows where it is missing.
async function fillVerbClasses(runner: Runner) {
  const { rows } = await runner.query(
    "select id, kana, kanji from items where part_of_speech = 'verb' and verb_class is null");
  for (const row of rows) {
    const cls = inferVerbClass(row.kana as string, row.kanji as string | null);
    if (cls) await runner.query("update items set verb_class = $1 where id = $2", [cls, row.id]);
  }
}

function db(): Promise<Runner> {
  if (!globalForDb.__langbrainDb) {
    globalForDb.__langbrainDb = connect().catch((e) => {
      globalForDb.__langbrainDb = undefined;
      throw e;
    });
  }
  return globalForDb.__langbrainDb;
}

export async function query<T = Row>(sql: string, params: unknown[] = []): Promise<T[]> {
  const runner = await db();
  return (await runner.query(sql, params)).rows as T[];
}
