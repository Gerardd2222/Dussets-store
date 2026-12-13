import Image from "next/image";

// Íconos oficiales de cada juego (ver public/catalog/PROCEDENCIA.md). Solo decoración.
export const MOSAIC_GAMES = [
  "blox-fruits", "rivals", "dress-to-impress", "blade-ball", "fisch", "jailbreak",
  "da-hood", "pet-simulator-99", "the-strongest-battlegrounds", "grand-piece-online", "evade", "forsaken",
];

/** Muro de íconos de juegos inclinado, con desvanecido azul. Decorativo (aria-hidden). */
export function GameMosaic({ games = MOSAIC_GAMES, className = "" }: { games?: string[]; className?: string }) {
  return (
    <div className={`mosaic ${className}`} aria-hidden="true">
      <div className="mosaic__grid">
        {[...games, ...games].map((g, i) => (
          <span key={`${g}-${i}`} className="mosaic__tile">
            <Image src={`/catalog/${g}/icono.webp`} alt="" width={160} height={160} sizes="120px" />
          </span>
        ))}
      </div>
    </div>
  );
}
