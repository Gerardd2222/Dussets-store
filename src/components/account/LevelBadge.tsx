import { useId } from "react";

// Insignia de nivel: escudo facetado con el tono de cada metal. SVG propio (sin imágenes externas).
const TONES: Record<string, [string, string, string]> = {
  Bronce: ["#f0b98a", "#b07243", "#5a3218"],
  Plata: ["#ffffff", "#c3c7cf", "#6c717b"],
  Oro: ["#fff1b8", "#e2b54a", "#8a5f12"],
  Platino: ["#f2fbff", "#a9c7d3", "#4d6b78"],
  Diamante: ["#e9fbff", "#7fd3f7", "#2a6f9a"],
};
const RANK = ["Bronce", "Plata", "Oro", "Platino", "Diamante"];

export function LevelBadge({ name, size = 56, locked = false }: { name: string; size?: number; locked?: boolean }) {
  const id = useId().replace(/:/g, "");
  const [hi, mid, lo] = TONES[name] ?? TONES.Plata!;
  const stars = Math.max(0, RANK.indexOf(name));
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label={`Nivel ${name}`} className={`lvl-badge${locked ? " lvl-badge--locked" : ""}`}>
      <defs>
        <linearGradient id={`g${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={hi} />
          <stop offset=".5" stopColor={mid} />
          <stop offset="1" stopColor={lo} />
        </linearGradient>
        <linearGradient id={`s${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".55" />
          <stop offset=".5" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d="M32 3 56 12v19c0 15-10 25-24 30C18 56 8 46 8 31V12Z" fill={`url(#g${id})`} stroke={lo} strokeWidth="1.5" />
      <path d="M32 9 50 16v15c0 11.5-7.4 19.6-18 23.8C21.4 50.6 14 42.5 14 31V16Z" fill="#0b0b0c" opacity=".82" />
      <path d="M32 3 56 12v19c0 4-1 7.6-2.6 10.8L32 30 10.6 41.8C9 38.6 8 35 8 31V12Z" fill={`url(#s${id})`} />
      {/* gema central */}
      <path d="M32 19 41 28 32 41 23 28Z" fill={`url(#g${id})`} stroke={hi} strokeOpacity=".6" />
      <path d="M32 19 41 28H23Z" fill="#fff" opacity=".35" />
      {Array.from({ length: stars }, (_, i) => {
        const x = 32 + (i - (stars - 1) / 2) * 7;
        return <circle key={i} cx={x} cy={47} r={2} fill={hi} />;
      })}
    </svg>
  );
}
