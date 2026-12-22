import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { listGames } from "@/server/catalog";
import { requestCurrency } from "@/server/prefs";
import { Money } from "@/components/ui/Money";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Juegos", description: "Gamepasses, frutas, boosts e ítems de los juegos de Roblox, con precio en tu moneda." };

export default async function GamesPage() {
  const currency = await requestCurrency();
  const games = await listGames(currency);
  return (
    <div className="shop-page">
      <header className="shop-page__head">
        <h1>Juegos</h1>
        <p className="muted">{games.length} juegos con {games.reduce((n, g) => n + g.productCount, 0)} productos. «Precio verificado» significa que lo comparamos con el precio oficial de Roblox.</p>
      </header>
      <div className="games-grid">
        {games.map((g, i) => (
          <Link key={g.slug} href={`/juegos/${g.slug}`} className="game-card">
            {g.icon && <Image src={g.icon} alt="" width={256} height={256} sizes="(max-width: 640px) 45vw, 200px" priority={i < 8} />}
            <span className="game-card__body">
              <strong>{g.name}</strong>
              <small className="muted">{g.productCount} productos{g.fromMinor != null ? <> · desde <Money minor={g.fromMinor} currency={currency} /></> : ""}</small>
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}
