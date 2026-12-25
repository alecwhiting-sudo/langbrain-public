"use client";
import Link from "next/link";
import { useEffect, useState } from "react";

// Where he stands now, what moved today / in 7 days / in 30 days, and known words week by week.
// The moments are worked out here, in his own time zone, and the server replays the answer log to them.

type Counts = { known: number; half_known: number; new: number };
type Moves = { became_known: number; became_half_known: number; slipped: number; started: number };
type Moment = {
  at: string; counts: Record<"listen" | "speak", Counts>; changes: Record<"listen" | "speak", Moves>;
  triaged: number; answers: number; in_app: number; with_assistant: number; got_it: number;
};
type Data = { now: { counts: Record<"listen" | "speak", Counts>; not_yet_triaged: number }; moments: Moment[] };

const DAY = 86_400_000;
const WEEKS = 8;
const PERIODS = ["Today", "7 days", "30 days", "All time"];

function moments() {
  const now = Date.now();
  const midnight = new Date(); midnight.setHours(0, 0, 0, 0);
  // "All time" is measured from before the first answer ever given.
  const periods = [midnight.getTime(), now - 7 * DAY, now - 30 * DAY, 0];
  // Week by week, ending now: the last point is the present.
  const weeks = Array.from({ length: WEEKS }, (_, i) => now - (WEEKS - 1 - i) * 7 * DAY);
  return [...periods, ...weeks].map((t) => new Date(t).toISOString());
}

const short = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });

export function Progress() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/progress", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ at: moments() }),
    })
      .then((r) => { if (!r.ok) throw new Error(); return r.json(); })
      .then(setData)
      .catch(() => setError("Could not load progress. Check your connection and try again."));
  }, []);

  return (
    <main className="page progress">
      <div className="bar">
        <Link className="home" href="/">← Home</Link>
        <div className="track" />
      </div>
      <h1 className="setup-title">Progress</h1>
      {error && <p className="lead" role="alert">{error}</p>}
      {!data && !error && <div className="word"><div className="kana" lang="ja">…</div></div>}
      {data && <Report data={data} />}
    </main>
  );
}

function Report({ data }: { data: Data }) {
  const periods = data.moments.slice(0, PERIODS.length);
  const weeks = data.moments.slice(PERIODS.length);
  const sum = (m: Moment, k: keyof Moves) => m.changes.listen[k] + m.changes.speak[k];
  // Net change in the record since the moment: everything, triage included.
  const net = (m: Moment, skill: "listen" | "speak", k: keyof Counts) => data.now.counts[skill][k] - m.counts[skill][k];
  const signed = (n: number) => (n > 0 ? `+${n}` : String(n));
  type Row = { label: string; value: (m: Moment) => string } | { group: string };
  const rows: Row[] = [
    { group: "Your record" },
    { label: "Known · hearing", value: (m) => signed(net(m, "listen", "known")) },
    { label: "Known · saying", value: (m) => signed(net(m, "speak", "known")) },
    { label: "Half-known", value: (m) => signed(net(m, "listen", "half_known") + net(m, "speak", "half_known")) },
    { label: "Words added", value: (m) => String(sum(m, "started")) },
    { group: "Through practice" },
    { label: "Learned to known", value: (m) => String(sum(m, "became_known")) },
    { label: "Slipped back", value: (m) => String(sum(m, "slipped")) },
    { group: "Activity" },
    { label: "Sorted in Triage", value: (m) => String(m.triaged) },
    { label: "Practised in the app", value: (m) => String(m.in_app) },
    { label: "Practised with Claude", value: (m) => String(m.with_assistant) },
    { label: "Got it", value: (m) => (m.answers ? `${Math.round((m.got_it / m.answers) * 100)}%` : "–") },
  ];
  return (
    <>
      <h2 className="p-h">Where you are now</h2>
      <div className="p-now">
        {(["listen", "speak"] as const).map((skill) => {
          const c = data.now.counts[skill];
          return (
            <div className="p-card" key={skill}>
              <div className="p-card-title">{skill === "listen" ? "Hearing · JP → EN" : "Saying · EN → JP"}</div>
              <div className="p-nums">
                <div><b className="n-know">{c.known}</b><span>known</span></div>
                <div><b className="n-half">{c.half_known}</b><span>half</span></div>
                <div><b className="n-new">{c.new}</b><span>new</span></div>
              </div>
            </div>
          );
        })}
      </div>
      <p className="p-note">{data.now.not_yet_triaged} words not yet sorted in Triage.</p>

      <h2 className="p-h">What moved</h2>
      <table className="p-table">
        <thead><tr><th scope="col"><span className="sr">Change</span></th>{PERIODS.map((p) => <th scope="col" key={p}>{p}</th>)}</tr></thead>
        <tbody>
          {rows.map((r) => "group" in r ? (
            <tr key={r.group} className="p-group"><th scope="rowgroup" colSpan={PERIODS.length + 1}>{r.group}</th></tr>
          ) : (
            <tr key={r.label}>
              <th scope="row">{r.label}</th>
              {periods.map((m, i) => (
                <td key={i}>{r.value(m)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="p-note">“Your record” is the whole change, Triage included: a word sorted as Know adds one
        known word. “Through practice” counts only words moved by answering them in the app or with Claude.
        Hearing and saying are counted separately, so one word can move in both. Got it is the share of
        practice answers marked Got it.</p>

      <h2 className="p-h">Known words, last {WEEKS} weeks</h2>
      <KnownChart weeks={weeks} />
    </>
  );
}

// Two lines: known for hearing and known for saying, at the end of each week.
function KnownChart({ weeks }: { weeks: Moment[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 340, H = 190, L = 34, R = 30, T = 12, B = 26;
  const series = [
    { key: "listen" as const, name: "Hearing", cls: "s1" },
    { key: "speak" as const, name: "Saying", cls: "s2" },
  ];
  const values = weeks.map((w) => ({ listen: w.counts.listen.known, speak: w.counts.speak.known }));
  const top = Math.max(5, ...values.flatMap((v) => [v.listen, v.speak]));
  const step = top <= 10 ? 2 : top <= 50 ? 10 : top <= 200 ? 50 : top <= 500 ? 100 : 250;
  const max = Math.ceil(top / step) * step;
  const x = (i: number) => L + (i * (W - L - R)) / (weeks.length - 1);
  const y = (v: number) => T + (H - T - B) * (1 - v / max);
  const ticks = Array.from({ length: max / step + 1 }, (_, i) => i * step);
  const last = values.length - 1;
  // Keep the two end labels apart when the lines finish close together.
  const ends = series.map((s) => ({ ...s, y: y(values[last][s.key]) }));
  if (Math.abs(ends[0].y - ends[1].y) < 14) {
    const mid = (ends[0].y + ends[1].y) / 2;
    const upper = ends[0].y <= ends[1].y ? 0 : 1;
    ends[upper].y = mid - 7; ends[1 - upper].y = mid + 7;
  }
  const h = hover ?? last;

  return (
    <figure className="p-chart">
      <div className="p-legend" aria-hidden="true">
        {series.map((s) => <span key={s.key}><i className={s.cls} />{s.name}</span>)}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img"
        aria-label={`Known words over ${WEEKS} weeks. Now: hearing ${values[last].listen}, saying ${values[last].speak}.`}
        onPointerLeave={() => setHover(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line className="grid" x1={L} x2={W - R} y1={y(t)} y2={y(t)} />
            <text className="axis" x={L - 6} y={y(t) + 4} textAnchor="end">{t}</text>
          </g>
        ))}
        {[0, Math.floor(last / 2), last].map((i) => (
          <text key={i} className="axis" x={x(i)} y={H - 6} textAnchor={i === 0 ? "start" : i === last ? "end" : "middle"}>
            {i === last ? "now" : short(weeks[i].at)}
          </text>
        ))}
        {hover !== null && <line className="cross" x1={x(h)} x2={x(h)} y1={T} y2={H - B} />}
        {series.map((s) => (
          <g key={s.key}>
            <polyline className={`line ${s.cls}`} points={values.map((v, i) => `${x(i)},${y(v[s.key])}`).join(" ")} />
            <circle className={`dot ${s.cls}`} cx={x(h)} cy={y(values[h][s.key])} r={4.5} />
          </g>
        ))}
        {ends.map((e) => (
          <text key={e.key} className="end" x={W - R + 8} y={e.y + 4}>{values[last][e.key]}</text>
        ))}
        {values.map((_, i) => (
          <rect key={i} className="hit" x={x(i) - (W - L - R) / (2 * last)} width={(W - L - R) / last}
            y={T} height={H - T - B} onPointerEnter={() => setHover(i)} onPointerDown={() => setHover(i)} />
        ))}
      </svg>
      <figcaption className="p-readout" aria-live="polite">
        {h === last ? "Now" : `Week to ${short(weeks[h].at)}`}: hearing <b>{values[h].listen}</b> · saying <b>{values[h].speak}</b>
      </figcaption>
      <details className="p-details">
        <summary>Show as a table</summary>
        <table className="p-table">
          <thead><tr><th scope="col">Week to</th><th scope="col">Hearing</th><th scope="col">Saying</th></tr></thead>
          <tbody>
            {weeks.map((w, i) => (
              <tr key={w.at}><th scope="row">{i === last ? "Now" : short(w.at)}</th><td>{values[i].listen}</td><td>{values[i].speak}</td></tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
