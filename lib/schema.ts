// The whole database schema. Every statement is safe to run repeatedly,
// so the app applies it automatically the first time it starts.
export const SCHEMA = `
create table if not exists items (
  id uuid primary key default gen_random_uuid(),
  type text not null default 'word' check (type in ('word','phrase','kanji','grammar')),
  kanji text,
  kana text not null,
  romaji text not null,
  english text not null,
  part_of_speech text,
  frequency_rank integer,
  notes text,
  first_source text not null default 'manual',
  created_at timestamptz not null default now()
);
create unique index if not exists items_kana_kanji on items (kana, coalesce(kanji, ''));
create index if not exists items_rank on items (frequency_rank);

create table if not exists sources (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('recording','text','chat','video')),
  title text,
  transcript text,
  audio_url text,
  created_at timestamptz not null default now()
);

create table if not exists skill_states (
  item_id uuid not null references items(id) on delete cascade,
  skill text not null check (skill in ('listen','read_kana','read_kanji','speak','write')),
  status text not null check (status in ('new','half_known','known')),
  stability real,
  difficulty real,
  due_at timestamptz,
  last_reviewed_at timestamptz,
  fsrs jsonb,
  primary key (item_id, skill)
);
create index if not exists skill_states_due on skill_states (skill, due_at);

create table if not exists review_events (
  id bigserial primary key,
  item_id uuid not null references items(id) on delete cascade,
  skill text not null,
  rating text check (rating in ('again','hard','good','easy')),
  kind text not null check (kind in ('graded','exposure')),
  client text not null,
  source_id uuid references sources(id) on delete set null,
  voided_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists review_events_item on review_events (item_id, skill);

create table if not exists occurrences (
  id bigserial primary key,
  item_id uuid not null references items(id) on delete cascade,
  source_id uuid not null references sources(id) on delete cascade,
  sentence_japanese text not null,
  sentence_english text not null
);

create table if not exists settings (
  id integer primary key default 1 check (id = 1),
  show_kanji boolean not null default false,
  show_furigana boolean not null default true,
  show_romaji boolean not null default true,
  active_skills text[] not null default array['listen']
);
insert into settings (id) values (1) on conflict do nothing;

-- Verbs: stored in polite form; the class is what lets the app work out every other form.
alter table items add column if not exists verb_class text
  check (verb_class in ('godan','ichidan','suru','kuru'));
alter table settings add column if not exists verb_form text not null default 'polite'
  check (verb_form in ('polite','plain'));
alter table settings add column if not exists show_conjugations boolean not null default false;
-- Which batches of built-in words have been loaded, so new batches are added exactly once.
alter table settings add column if not exists seed_version integer not null default 0;
-- His own standing instructions to any AI assistant about how he wants to be taught.
alter table settings add column if not exists teaching_notes text;
-- Which way the Review screen tests: Japanese to English (the listen skill) or English to Japanese (speak).
alter table settings add column if not exists review_direction text not null default 'ja_en'
  check (review_direction in ('ja_en','en_ja'));
-- 'mix' (both ways) was added later. The app checks the value itself, so the database check is dropped.
alter table settings drop constraint if exists settings_review_direction_check;
-- Which words Review offers: all of them, verbs only, or everything except verbs.
alter table settings add column if not exists review_focus text not null default 'all';
`;
