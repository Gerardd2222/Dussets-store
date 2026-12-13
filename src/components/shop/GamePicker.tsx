"use client";

import Link from "next/link";
import Image from "next/image";
import { useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import { Search, Star, PanelLeftClose, PanelLeftOpen, ChevronDown } from "lucide-react";
import { Dialog } from "@/components/ui/Dialog";
import { useStore } from "@/features/store/StoreProvider";

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "");

function GameTile({ slug, name, icon, onClick }: { slug: string; name: string; icon: string | null; onClick?: () => void }) {
  const { favorites, toggleFavorite } = useStore();
  const fav = favorites.includes(slug);
  return (
    <div className="gtile">
      <Link href={`/juegos/${slug}`} className="gtile__link" onClick={onClick}>
        {icon ? <Image src={icon} alt="" width={256} height={256} sizes="160px" /> : <span className="gtile__ph" aria-hidden="true" />}
        <span className="gtile__name">{name}</span>
      </Link>
      <button type="button" className={`gtile__fav ${fav ? "is-on" : ""}`} aria-pressed={fav} aria-label={fav ? `Quitar ${name} de favoritos` : `Añadir ${name} a favoritos`} onClick={() => toggleFavorite(slug)}>
        <Star size={14} aria-hidden="true" />
      </button>
    </div>
  );
}

export function GamePicker({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { catalog, favorites, recentGames } = useStore();
  const [q, setQ] = useState("");
  const games = catalog.games;
  const shown = useMemo(() => (q.trim() ? games.filter((g) => norm(g.name).includes(norm(q.trim()))) : games), [games, q]);
  const fav = games.filter((g) => favorites.includes(g.slug));
  const recent = recentGames.map((s) => games.find((g) => g.slug === s)).filter((g): g is (typeof games)[number] => !!g).slice(0, 5);
  return (
    <Dialog open={open} onClose={onClose} label="Elegir juego" wide>
      <div className="picker">
        <header>
          <h2>Elegir juego</h2>
          <p className="muted">{games.length} juegos en el catálogo</p>
        </header>
        <label className="field-search">
          <Search size={17} aria-hidden="true" />
          <input data-autofocus type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Busca un juego" aria-label="Buscar juego" />
        </label>
        <div className="picker__scroll">
          {!q && recent.length > 0 && (
            <section>
              <h3>Recientes</h3>
              <div className="gtiles">{recent.map((g) => <GameTile key={g.slug} {...g} onClick={onClose} />)}</div>
            </section>
          )}
          {!q && fav.length > 0 && (
            <section>
              <h3>Favoritos</h3>
              <div className="gtiles">{fav.map((g) => <GameTile key={g.slug} {...g} onClick={onClose} />)}</div>
            </section>
          )}
          <section>
            <h3>{q ? `Resultados (${shown.length})` : "Todos los juegos"}</h3>
            {shown.length ? (
              <div className="gtiles">{shown.map((g) => <GameTile key={g.slug} {...g} onClick={onClose} />)}</div>
            ) : (
              <p className="muted">No tenemos ese juego todavía. Puedes pedirlo desde el asistente.</p>
            )}
          </section>
        </div>
      </div>
    </Dialog>
  );
}

/** Menú lateral de juegos: buscador, favoritos, juego activo y vista compacta. En móvil es un panel plegable. */
export function GameSidebar() {
  const { catalog, favorites, toggleFavorite } = useStore();
  const pathname = usePathname();
  const active = pathname.split("/")[2] ?? "";
  const [q, setQ] = useState("");
  const [compact, setCompact] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const games = useMemo(() => {
    const list = q.trim() ? catalog.games.filter((g) => norm(g.name).includes(norm(q.trim()))) : catalog.games;
    return [...list.filter((g) => favorites.includes(g.slug)), ...list.filter((g) => !favorites.includes(g.slug))];
  }, [catalog.games, q, favorites]);
  const current = catalog.games.find((g) => g.slug === active);

  return (
    <aside className={`gside ${compact ? "is-compact" : ""} ${mobileOpen ? "is-open" : ""}`} aria-label="Juegos">
      <button type="button" className="gside__mtoggle" aria-expanded={mobileOpen} onClick={() => setMobileOpen((o) => !o)}>
        {current?.icon && <Image src={current.icon} alt="" width={28} height={28} />}
        <span>{current ? current.name : "Elegir juego"}</span>
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      <div className="gside__panel">
        <div className="gside__top">
          {!compact && (
            <label className="field-search field-search--sm">
              <Search size={15} aria-hidden="true" />
              <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar juego" aria-label="Buscar juego en el menú" />
            </label>
          )}
          <button type="button" className="icon-btn icon-btn--sm gside__compact" aria-pressed={compact} aria-label={compact ? "Vista amplia" : "Vista compacta"} onClick={() => setCompact((c) => !c)}>
            {compact ? <PanelLeftOpen size={16} aria-hidden="true" /> : <PanelLeftClose size={16} aria-hidden="true" />}
          </button>
        </div>
        <ul className="gside__list">
          {games.map((g) => (
            <li key={g.slug}>
              <Link href={`/juegos/${g.slug}`} aria-current={g.slug === active ? "page" : undefined} title={g.name} onClick={() => setMobileOpen(false)}>
                {g.icon ? <Image src={g.icon} alt="" width={32} height={32} /> : <span className="gside__ph" aria-hidden="true" />}
                <span className={compact ? "visually-hidden" : ""}>{g.name}</span>
              </Link>
              {!compact && (
                <button type="button" className={`gside__fav ${favorites.includes(g.slug) ? "is-on" : ""}`} aria-pressed={favorites.includes(g.slug)} aria-label={`Favorito: ${g.name}`} onClick={() => toggleFavorite(g.slug)}>
                  <Star size={13} aria-hidden="true" />
                </button>
              )}
            </li>
          ))}
          {games.length === 0 && <li className="muted gside__none">Sin coincidencias</li>}
        </ul>
      </div>
    </aside>
  );
}
