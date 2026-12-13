import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { Gamepad2 } from "lucide-react";
import { search } from "@/server/catalog";
import { requestCurrency } from "@/server/prefs";
import { Money } from "@/components/ui/Money";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Buscar", robots: { index: false } };

export default async function SearchPage(props: PageProps<"/buscar">) {
  const sp = await props.searchParams;
  const q = (typeof sp.q === "string" ? sp.q : "").slice(0, 80);
  const currency = await requestCurrency();
  const hits = q ? await search(q, currency, 60) : [];
  return (
    <div className="page">
      <div className="wrap">
        <header className="page__head">
          <h1>{q ? <>Resultados para «{q}»</> : "Buscar"}</h1>
          <p className="muted">{q ? `${hits.length} resultados entre juegos y productos.` : "Escribe arriba el nombre de un juego o producto."}</p>
        </header>
        {q && hits.length === 0 && (
          <div className="empty-state">
            <strong>Nada coincide con «{q}».</strong>
            <p className="muted">Revisa cómo se escribe, prueba con el nombre del juego o explora la lista.</p>
            <Link href="/juegos" className="btn btn--secondary">Ver todos los juegos</Link>
          </div>
        )}
        <ul className="results">
          {hits.map((h) => (
            <li key={h.href}>
              <Link href={h.href} className="result">
                <span className="result__img">{h.image ? <Image src={h.image} alt="" width={72} height={72} /> : <Gamepad2 size={22} aria-hidden="true" />}</span>
                <span className="result__txt"><strong>{h.title}</strong><small className="muted">{h.subtitle}</small></span>
                {h.priceMinor != null && <strong><Money minor={h.priceMinor} currency={currency} /></strong>}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
