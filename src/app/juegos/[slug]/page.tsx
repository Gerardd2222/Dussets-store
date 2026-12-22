import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { Boxes, ShieldCheck, ShieldQuestion, Tag, Search, UserRound, PackageCheck } from "lucide-react";
import { getGame, listGames } from "@/server/catalog";
import { requestCurrency } from "@/server/prefs";
import { GameCatalog } from "@/components/shop/GameCatalog";
import { FavoriteButton } from "@/components/shop/FavoriteButton";
import { Money } from "@/components/ui/Money";

export const dynamic = "force-dynamic";

export async function generateMetadata(props: PageProps<"/juegos/[slug]">): Promise<Metadata> {
  const { slug } = await props.params;
  const g = await getGame(slug, "COP");
  return g ? { title: `${g.game.name}: gamepasses e ítems`, description: `${g.game.productCount} productos de ${g.game.name} con precio en tu moneda.` } : {};
}

const GAME_FAQ = (name: string) => [
  { q: `¿Cómo recibo un producto de ${name}?`, a: "Nos das tu usuario de Roblox (nunca la contraseña). Cuando el pago se confirma, una persona del equipo hace la entrega dentro del juego y el pedido queda con su evidencia. Cada producto indica si su método de entrega ya está verificado." },
  { q: "¿Tengo que estar conectado?", a: "En la mayoría de entregas dentro del juego sí conviene que estés conectado. Te avisamos en tu panel de pedidos cuando toca." },
  { q: "¿Puedo regalar cualquier pase?", a: "No. Regalar depende de lo que permita cada juego; por eso verificamos producto por producto y solo vendemos con un método de entrega confirmado." },
  { q: "¿Hay cargos extra al pagar?", a: "Solo el cargo del método de pago que elijas, si tiene. Lo ves en el resumen antes de confirmar; no se suma nada después." },
];

export default async function GamePage(props: PageProps<"/juegos/[slug]">) {
  const { slug } = await props.params;
  const currency = await requestCurrency();
  const data = await getGame(slug, currency);
  if (!data) notFound();
  const { game, products, reviews, commerceEnabled } = data;
  const others = (await listGames(currency)).filter((g) => g.slug !== slug).slice(0, 6);

  return (
    <div className="shop-page">
      <header className="ghead">
        {game.icon && <Image src={game.icon} alt="" width={256} height={256} className="ghead__icon" priority />}
        <div className="ghead__body">
          <div className="ghead__title">
            <h1>{game.name}</h1>
            <FavoriteButton slug={game.slug} name={game.name} />
          </div>
          <ul className="ghead__facts">
            <li><Boxes size={14} aria-hidden="true" /> {game.productCount} productos</li>
            {game.fromMinor != null && <li><Tag size={14} aria-hidden="true" /> Desde <Money minor={game.fromMinor} currency={currency} /></li>}
            {game.deliveryVerified ? (
              <li className="is-ok"><ShieldCheck size={14} aria-hidden="true" /> Precios verificados</li>
            ) : (
              <li><ShieldQuestion size={14} aria-hidden="true" /> Entrega en verificación por producto</li>
            )}
            {!commerceEnabled && <li className="is-demo">Demo</li>}
          </ul>
        </div>
      </header>

      <Suspense>
        <GameCatalog products={products} categories={game.categories} currency={currency} />
      </Suspense>

      <section className="gblock">
        <h2>Así te llega</h2>
        <ol className="steps3">
          <li><span className="steps3__icon"><Search size={18} aria-hidden="true" /></span><strong>Eliges y pagas</strong><p>En tu moneda, con los métodos de tu país. El total aparece antes de confirmar.</p></li>
          <li><span className="steps3__icon"><UserRound size={18} aria-hidden="true" /></span><strong>Pones tu usuario</strong><p>Solo el usuario de Roblox. La contraseña, nunca.</p></li>
          <li><span className="steps3__icon"><PackageCheck size={18} aria-hidden="true" /></span><strong>Lo entregamos</strong><p>Dentro del juego, con el estado real en tu panel. Si no podemos entregar, se reembolsa.</p></li>
        </ol>
      </section>

      <section className="gblock gblock--split">
        <div>
          <h2>Preguntas sobre {game.name}</h2>
          <div className="faq-list">
            {GAME_FAQ(game.name).map((f) => (
              <details key={f.q}>
                <summary>{f.q}</summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </div>
        <div>
          <h2>Reseñas de {game.name}</h2>
          {reviews.length ? (
            <ul className="mini-reviews">{reviews.slice(0, 4).map((r) => <li key={r.id}><strong>{r.name}</strong> · {"★".repeat(r.rating)}<p>{r.comment}</p><small className="muted">Compra verificada</small></li>)}</ul>
          ) : (
            <div className="empty-state empty-state--left">
              <strong>Aún no hay reseñas verificadas de este juego.</strong>
              <p className="muted">Solo publicamos reseñas de pedidos entregados. No mostramos opiniones inventadas.</p>
            </div>
          )}
        </div>
      </section>

      <section className="gblock">
        <h2>Sigue explorando</h2>
        <div className="related-links">
          <Link href="/robux" className="rlink"><strong>Comprar Robux</strong><small>Por Grupo o Gamepass</small></Link>
          {others.map((g) => (
            <Link key={g.slug} href={`/juegos/${g.slug}`} className="rlink">
              {g.icon && <Image src={g.icon} alt="" width={40} height={40} />}
              <span><strong>{g.name}</strong><small>{g.productCount} productos</small></span>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
