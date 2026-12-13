import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight, ExternalLink } from "lucide-react";
import { findArticle, HELP_ARTICLES, HELP_VERSION } from "@/server/help/articles";
import { HelpAsk } from "@/components/assistant/HelpAsk";

export function generateStaticParams() {
  return HELP_ARTICLES.map((a) => ({ slug: a.slug }));
}

export async function generateMetadata(props: PageProps<"/ayuda/[slug]">): Promise<Metadata> {
  const a = findArticle((await props.params).slug);
  return a ? { title: a.title, description: a.summary } : {};
}

export default async function ArticlePage(props: PageProps<"/ayuda/[slug]">) {
  const a = findArticle((await props.params).slug);
  if (!a) notFound();
  const related = HELP_ARTICLES.filter((x) => x.topic === a.topic && x.slug !== a.slug).slice(0, 4);
  return (
    <div className="page">
      <article className="wrap help-article">
        <nav aria-label="Migas de pan" className="crumbs"><Link href="/ayuda">Ayuda</Link><ChevronRight size={14} aria-hidden="true" /><span>{a.title}</span></nav>
        <h1>{a.title}</h1>
        <p className="lead muted">{a.summary}</p>
        {a.steps && (
          <ol className="help-steps">{a.steps.map((s, i) => <li key={s}><span>{i + 1}</span><p>{s}</p></li>)}</ol>
        )}
        {a.body.map((p) => <p key={p}>{p}</p>)}
        {(a.links || a.verifyCta) && (
          <div className="btn-row">
            {a.links?.map((l) => (
              <a key={l.href} href={l.href} className="btn btn--secondary" target={l.href.startsWith("http") ? "_blank" : undefined} rel="noopener noreferrer">
                {l.label} {l.href.startsWith("http") && <ExternalLink size={14} aria-hidden="true" />}
              </a>
            ))}
            {a.verifyCta && <Link href="/robux" className="btn btn--primary">Volver a verificar mi pase</Link>}
          </div>
        )}
        {a.sources && <p className="muted help-src">Fuente: {a.sources.map((s) => <a key={s} href={s} className="link" target="_blank" rel="noopener noreferrer">{s.replace("https://", "")}</a>)} · revisión {HELP_VERSION}</p>}
        {related.length > 0 && (
          <section className="help__topic">
            <h2>Relacionadas</h2>
            <ul className="help__list">{related.map((r) => <li key={r.slug}><Link href={`/ayuda/${r.slug}`}><strong>{r.title}</strong><span className="muted">{r.summary}</span></Link></li>)}</ul>
          </section>
        )}
        <HelpAsk />
      </article>
    </div>
  );
}
