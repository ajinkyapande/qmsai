import Link from "next/link";
import { HELP_TOPICS, searchTopics } from "../../../lib/help";

export const dynamic = "force-dynamic";

/** In-app documentation: every screen, workflow, role and field. */
export default async function HelpIndex({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  const found = q ? searchTopics(q) : [];
  const groups = [...new Set(HELP_TOPICS.map((t) => t.group))];
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Help and documentation</h1>
          <p>What each screen is for, who can use it, the steps, and what every field means. Press the <strong>?</strong> icon in the top bar on any screen to jump to its topic.</p>
        </div>
      </div>
      <form method="get" className="card form help-search" role="search">
        <label className="field">Search the documentation
          <input name="q" defaultValue={q ?? ""} placeholder="for example: concession, effective date, lot hold, calibration" />
        </label>
        <button type="submit">Search</button>
      </form>
      {q ? (
        <div className="card">
          <div className="card-head"><h2>Results for “{q}”</h2><span className="muted small">{found.length} topic(s)</span></div>
          {found.length === 0 ? <p className="muted">Nothing found. Try another word, or browse the topics below.</p> : (
            <ul className="help-results">
              {found.map((r) => <li key={r.topic.slug}><Link href={`/help/${r.topic.slug}`}>{r.topic.title}</Link><span className="muted small"> {r.snippet}</span></li>)}
            </ul>
          )}
        </div>
      ) : null}
      {groups.map((g) => (
        <section key={g} className="help-group">
          <h2>{g}</h2>
          <div className="help-cards">
            {HELP_TOPICS.filter((t) => t.group === g).map((t) => (
              <Link key={t.slug} href={`/help/${t.slug}`} className="card help-card">
                <strong>{t.title}</strong>
                <span className="muted small">{t.summary}</span>
              </Link>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}
