import Link from "next/link";
import Image from "next/image";
import { ArrowRight, Coins, Gamepad2 } from "lucide-react";
import type { PublicGame } from "@/server/catalog";
import type { CurrencyCode } from "@/server/domain/money";
import { Money } from "@/components/ui/Money";

export function GamesShowcase({ games, currency }: { games: PublicGame[]; currency: CurrencyCode }) {
  const featured = games.slice(0, 8);
  const totalProducts = games.reduce((n, g) => n + g.productCount, 0);
  return (
    <section className="showcase" id="juegos" aria-labelledby="juegos-title">
      <div className="wrap">
        <div className="showcase__tiles">
          <Link href="/robux" className="cat-tile">
            <span className="cat-tile__icon"><Coins size={26} aria-hidden="true" /></span>
            <strong>Robux</strong>
            <small className="muted">Por Grupo o Gamepass · pase verificado antes de pagar</small>
          </Link>
          <Link href="/juegos" className="cat-tile">
            <span className="cat-tile__icon"><Gamepad2 size={26} aria-hidden="true" /></span>
            <strong>Ítems de juegos</strong>
            <small className="muted">{games.length} juegos · {totalProducts} productos</small>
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
      </div>
    </section>
  );
}
