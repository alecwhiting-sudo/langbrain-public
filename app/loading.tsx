// Shown the moment a link is tapped, while the next screen is fetched, so the app never looks frozen.
export default function Loading() {
  return (
    <main className="page loading-page" aria-busy="true">
      <div className="mark">Langbrain</div>
      <div className="word"><div className="kana" lang="ja">…</div></div>
    </main>
  );
}
