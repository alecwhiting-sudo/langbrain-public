import Link from "next/link";
import { Suspense } from "react";
import { browserIsAuthorised } from "@/lib/auth";
import { homeSummary } from "@/lib/store";
import { Locked } from "./locked";

export const dynamic = "force-dynamic";

type Summary = Awaited<ReturnType<typeof homeSummary>>;
type Result = { f: Summary; error?: undefined } | { f?: undefined; error: string };

// The buttons appear straight away; the numbers fill in once the database answers.
// That matters when the database has been asleep and takes a moment to wake.
export default async function Home() {
  if (!(await browserIsAuthorised())) return <Locked />;
  const summary: Promise<Result> = homeSummary().then(
    (f) => ({ f }),
    (e) => ({ error: e instanceof Error ? e.message || e.name : String(e) }),
  );
  return (
    <main className="page">
      <div className="mark">Langbrain</div>
      <h1>日本語</h1>
      <p className="lead">Everything you know, half-know and are learning, in one place.</p>
      <Suspense fallback={<StatsShell />}><Stats summary={summary} /></Suspense>
      <Link className="big-link" href="/review">
        Review
        <small><Suspense fallback="…"><DueLine summary={summary} /></Suspense></small>
      </Link>
      <Link className="big-link quiet" href="/triage">
        Triage
        <small><Suspense fallback="…"><TriageLine summary={summary} /></Suspense></small>
      </Link>
      <Link className="big-link quiet" href="/progress">
        Progress
        <small>What you know now, and what moved this week</small>
      </Link>
      <Suspense fallback={null}><Note summary={summary} /></Suspense>
    </main>
  );
}

function StatsShell() {
  return (
    <div className="stats" aria-busy="true">
      {["known", "half-known", "new"].map((l) => <div className="stat" key={l}><b>…</b><span>{l}</span></div>)}
    </div>
  );
}

async function Stats({ summary }: { summary: Promise<Result> }) {
  const { f, error } = await summary;
  if (error !== undefined) {
    // Only the signed-in owner reaches this point, so it is safe to show what went wrong.
    return (
      <div className="card-error" role="alert">
        <b>Database problem.</b> You are signed in, but the database did not answer.
        <code>{error}</code>
      </div>
    );
  }
  const listen = f.by_skill.listen ?? {};
  return (
    <div className="stats">
      <div className="stat"><b>{listen.known ?? 0}</b><span>known</span></div>
      <div className="stat"><b>{listen.half_known ?? 0}</b><span>half-known</span></div>
      <div className="stat"><b>{listen.new ?? 0}</b><span>new</span></div>
    </div>
  );
}

async function DueLine({ summary }: { summary: Promise<Result> }) {
  const { f } = await summary;
  if (!f) return "";
  const n = f.due_for_review;
  return n > 0 ? `${n} ${n === 1 ? "word" : "words"} due now` : "Nothing due right now";
}

async function TriageLine({ summary }: { summary: Promise<Result> }) {
  const { f } = await summary;
  if (!f) return "";
  return f.not_yet_triaged > 0 ? `${f.not_yet_triaged} words waiting for a quick verdict` : "All words sorted";
}

async function Note({ summary }: { summary: Promise<Result> }) {
  const { f } = await summary;
  if (!f) return null;
  return <p className="note">{f.total_items} items in the store. Conversation breakdown comes next.</p>;
}
