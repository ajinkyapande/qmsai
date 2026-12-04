import Link from "next/link";
import { notFound } from "next/navigation";
import { HELP_TOPICS, renderTopic } from "../../../../lib/help";

export const dynamic = "force-dynamic";

/** One help topic: a topic menu on the left, the text in the middle, "on this page" at the top. */
export default async function HelpTopicPage({ params }: { params: Promise<{ topic: string }> }) {
  const { topic: slug } = await params;
  const index = HELP_TOPICS.findIndex((t) => t.slug === slug);
  const topic = HELP_TOPICS[index];
  if (topic === undefined) notFound();
  const { html, outline } = renderTopic(topic);
  const prev = HELP_TOPICS[index - 1];
  const next = HELP_TOPICS[index + 1];
  return (
    <div className="help">
      <nav className="help-nav card" aria-label="Help topics">
        <Link href="/help" className="help-nav-home">All topics</Link>
        {[...new Set(HELP_TOPICS.map((t) => t.group))].map((g) => (
          <div key={g}>
            <span className="nav-label">{g}</span>
            <ul>
              {HELP_TOPICS.filter((t) => t.group === g).map((t) => (
                <li key={t.slug}><Link href={`/help/${t.slug}`} aria-current={t.slug === slug ? "page" : undefined}>{t.title}</Link></li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
      <article className="help-body card">
        {outline.length > 0 ? (
          <details className="help-toc">
            <summary>On this page ({outline.length} sections)</summary>
            <ul>{outline.map((o) => <li key={o.id} className={o.level === 3 ? "sub" : ""}><a href={`#${o.id}`}>{o.text}</a></li>)}</ul>
          </details>
        ) : null}
        <div className="help-text" dangerouslySetInnerHTML={{ __html: html }} />
        <div className="help-pager">
          {prev ? <Link href={`/help/${prev.slug}`}>← {prev.title}</Link> : <span />}
          {next ? <Link href={`/help/${next.slug}`}>{next.title} →</Link> : <span />}
        </div>
      </article>
    </div>
  );
}
