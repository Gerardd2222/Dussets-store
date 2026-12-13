import type { Metadata } from "next";
import Link from "next/link";
import { HELP_ARTICLES, HELP_VERSION, searchArticles } from "@/server/help/articles";
import { HelpAsk } from "@/components/assistant/HelpAsk";

export const metadata: Metadata = { title: "Centro de ayuda", description: "Guías para crear tu pase, poner el precio exacto, consultar tu pedido y entender pago y entrega." };

const TOPICS: Record<string, string> = { robux: "Robux y pases", items: "Ítems de juegos", orders: "Pedidos y pagos", account: "Tu cuenta", safety: "Seguridad" };

export default async function HelpPage(props: PageProps<"/ayuda">) {
  const sp = await props.searchParams;
  const q = typeof sp.q === "string" ? sp.q.slice(0, 80) : "";
  const found = q ? searchArticles(q, 10) : null;
  return (
    <div className="page">
      <div className="wrap help">
        <header className="page__head">
          <h1>Centro de ayuda</h1>
          <p className="muted">Guías revisadas con la documentación oficial de Roblox. Versión {HELP_VERSION}.</p>
          <form className="help__search" action="/ayuda">
            <input type="search" name="q" defaultValue={q} placeholder="Busca: precio del pase, reembolso, grupo…" aria-label="Buscar en la ayuda" />
            <button className="btn btn--primary">Buscar</button>
          </form>
        </header>
        {found ? (
          <section>
            <h2>{found.length} guías para «{q}»</h2>
            <ul className="help__list">{found.map((a) => <li key={a.slug}><Link href={`/ayuda/${a.slug}`}><strong>{a.title}</strong><span className="muted">{a.summary}</span></Link></li>)}</ul>
            {found.length === 0 && <p className="muted">No hay guías sobre eso. Pregunta al asistente o pide hablar con una persona.</p>}
          </section>
        ) : (
          Object.entries(TOPICS).map(([t, label]) => {
            const list = HELP_ARTICLES.filter((a) => a.topic === t);
            return list.length ? (
              <section key={t} className="help__topic">
                <h2>{label}</h2>
                <ul className="help__list">{list.map((a) => <li key={a.slug}><Link href={`/ayuda/${a.slug}`}><strong>{a.title}</strong><span className="muted">{a.summary}</span></Link></li>)}</ul>
              </section>
            ) : null;
          })
        )}
        <HelpAsk />
      </div>
    </div>
  );
}
