import Link from "next/link";
import Image from "next/image";
import { ArrowRight, Coins, Gamepad2, Flame } from "lucide-react";
import type { PublicGame, PublicProduct } from "@/server/catalog";
import { ProductCard } from "@/components/shop/ProductCard";
import type { CurrencyCode } from "@/server/domain/money";
import { Money } from "@/components/ui/Money";

export function GamesShowcase({ games, currency, popular = [] }: { games: PublicGame[]; currency: CurrencyCode; popular?: Array<PublicProduct & { gameName: string }> }) {
  const featured = games.slice(0, 8);
  const totalProducts = games.reduce((n, g) => n + g.productCount, 0);
  return (
    <section className="showcase" id="juegos" aria-labelledby="juegos-title">
      <div className="wrap">
        <div className="showcase__tiles">
          <Link href="/robux" className="cat-tile cat-tile--img">
            <span className="cat-tile__text">
              <span className="cat-tile__icon"><Coins size={26} aria-hidden="true" /></span>
              <strong>Robux</strong>
              <small className="muted">Por Grupo o Gamepass · pase verificado antes de pagar</small>
              <span className="cat-tile__cta">Comprar Robux <ArrowRight size={15} aria-hidden="true" /></span>
            </span>
            <Image className="cat-tile__art" src="/img/pack-stack.webp" alt="" width={420} height={420} sizes="(max-width: 640px) 40vw, 260px" />
          </Link>
          <Link href="/juegos" className="cat-tile cat-tile--img">
            <span className="cat-tile__text">
              <span className="cat-tile__icon"><Gamepad2 size={26} aria-hidden="true" /></span>
              <strong>Ítems de juegos</strong>
              <small className="muted">{games.length} juegos · {totalProducts} productos</small>
              <span className="cat-tile__cta">Ver juegos <ArrowRight size={15} aria-hidden="true" /></span>
            </span>
            <span className="cat-tile__stack" aria-hidden="true">
              {games.slice(0, 4).map((g) => g.icon && <Image key={g.slug} src={g.icon} alt="" width={140} height={140} sizes="110px" />)}
            </span>
          </Link>
        </div>
        <div className="showcase__head">
          <div>
            <h2 id="juegos-title">Elige tu juego</h2>
            <p className="muted">Gamepasses, frutas y boosts con precio en tu moneda. Empieza por Blox Fruits.</p>
          </div>
          <Link href="/juegos" className="link">Ver todos los juegos <ArrowRight size={14} aria-hidden="true" /></Link>
        </div>
        <div className="showcase__row">
          {featured.map((g, i) => (
            <Link key={g.slug} href={`/juegos/${g.slug}`} className={`game-card ${i === 0 ? "game-card--lead" : ""}`}>
              {g.icon && <Image src={g.icon} alt="" width={256} height={256} sizes="(max-width: 640px) 40vw, 180px" />}
              <span className="game-card__body">
                <strong>{g.name}</strong>
                <small className="muted">{g.productCount} productos{g.fromMinor != null ? <> · desde <Money minor={g.fromMinor} currency={currency} /></> : ""}</small>
              </span>
            </Link>
          ))}
        </div>

        {popular.length > 0 && (
          <div className="popular">
            <div className="showcase__head">
              <div>
                <h2 className="popular__title"><Flame size={26} aria-hidden="true" /> Lo más popular</h2>
                <p className="muted">Los gamepasses y frutas que más se piden, con precio en tu moneda.</p>
              </div>
              <Link href="/buscar" className="link">Buscar productos <ArrowRight size={14} aria-hidden="true" /></Link>
            </div>
            <div className="popular__grid">
              {popular.map((p) => (
                <div key={p.key} className="popular__item">
                  <Link href={`/juegos/${p.gameSlug}`} className="popular__game">{p.gameName}</Link>
                  <ProductCard product={p} currency={currency} />
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
