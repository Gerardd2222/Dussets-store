"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Bell, ChevronDown, Gamepad2, Globe, LogIn, Menu, Search, ShoppingBag } from "lucide-react";
import { Brand } from "./Brand";
import { apiFetch, useStore } from "@/features/store/StoreProvider";
import { Money } from "@/components/ui/Money";
import { GamePicker } from "@/components/shop/GamePicker";
import { SideMenu } from "./SideMenu";
import type { SearchHit } from "@/server/catalog";
import type { Notification } from "@/server/account";
import type { CurrencyCode } from "@/server/domain/money";
import type { CountryCode } from "@/server/domain/catalogSeed";
import { Flag } from "@/components/ui/Flag";

function useOutside(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && close();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, close]);
  return ref;
}

// ---------- Búsqueda global ----------

export function SearchBox({ autoFocus = false, onNavigate }: { autoFocus?: boolean; onNavigate?: () => void }) {
  const router = useRouter();
  const params = useSearchParams();
  const pathname = usePathname();
  const { currency } = useStore();
  const [q, setQ] = useState(pathname === "/buscar" ? (params.get("q") ?? "") : "");
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const listId = useId();
  const close = useCallback(() => setOpen(false), []);
  const ref = useOutside(open, close);

  useEffect(() => {
    if (pathname === "/buscar") setQ(params.get("q") ?? "");
  }, [pathname, params]);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      setHits(null);
      return;
    }
    const ctl = new AbortController();
    const t = window.setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(term)}&currency=${currency}`, { signal: ctl.signal })
        .then((r) => r.json())
        .then((d: { items: SearchHit[] }) => {
          setHits(d.items);
          setActive(-1);
        })
        .catch(() => {});
    }, 160);
    return () => {
      ctl.abort();
      window.clearTimeout(t);
    };
  }, [q, currency]);

  const go = (href: string) => {
    setOpen(false);
    onNavigate?.();
    router.push(href);
  };

  return (
    <div className="search" ref={ref}>
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          if (active >= 0 && hits?.[active]) go(hits[active]!.href);
          else if (q.trim()) go(`/buscar?q=${encodeURIComponent(q.trim())}`);
        }}
      >
        <Search size={17} aria-hidden="true" className="search__icon" />
        <input
          type="search"
          value={q}
          autoFocus={autoFocus}
          placeholder="Buscar juegos, gamepasses, frutas…"
          aria-label="Buscar juegos y productos"
          role="combobox"
          aria-expanded={open && !!hits}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (!hits?.length) return;
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((a) => Math.min(hits.length - 1, a + 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => Math.max(-1, a - 1));
            }
          }}
        />
      </form>
      {open && hits && q.trim().length >= 2 && (
        <div className="search__pop" id={listId} role="listbox" aria-label="Resultados">
          {hits.length === 0 ? (
            <p className="search__empty">
              Sin resultados para «{q.trim()}». Prueba con el nombre del juego o revisa la{" "}
              <Link href="/juegos" onClick={() => setOpen(false)}>lista de juegos</Link>.
            </p>
          ) : (
            <>
              {hits.map((h, i) => (
                <button
                  type="button"
                  role="option"
                  id={`${listId}-${i}`}
                  aria-selected={i === active}
                  key={h.href}
                  className="search__hit"
                  onMouseEnter={() => setActive(i)}
                  onClick={() => go(h.href)}
                >
                  <span className="search__thumb">{h.image ? <Image src={h.image} alt="" width={40} height={40} /> : <Gamepad2 size={18} aria-hidden="true" />}</span>
                  <span className="search__text">
                    <strong>{h.title}</strong>
                    <small>{h.subtitle}</small>
                  </span>
                  {h.priceMinor != null && <span className="search__price"><Money minor={h.priceMinor} currency={currency} /></span>}
                </button>
              ))}
              <button type="button" className="search__all" onClick={() => go(`/buscar?q=${encodeURIComponent(q.trim())}`)}>
                Ver todos los resultados
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

// ---------- Moneda e idioma (preferencias separadas) ----------

const CURRENCY_NAMES: Record<CurrencyCode, string> = {
  COP: "Peso colombiano",
  MXN: "Peso mexicano",
  PEN: "Sol peruano",
  ARS: "Peso argentino",
  CLP: "Peso chileno",
  BRL: "Real brasileño",
  USD: "Dólar",
  USDT: "USDT",
};

/** Bandera de la moneda: la del país; USD y USDT usan el símbolo global. */
const CURRENCY_FLAG: Record<CurrencyCode, CountryCode> = { COP: "CO", MXN: "MX", PEN: "PE", ARS: "AR", CLP: "CL", BRL: "BR", USD: "GL", USDT: "GL" };
function CurrencyFlag({ currency }: { currency: CurrencyCode }) {
  if (currency === "USDT") return <span className="cur-flag cur-flag--usdt" aria-hidden="true">₮</span>;
  if (currency === "USD") return <span className="cur-flag cur-flag--usd" aria-hidden="true">$</span>;
  return <Flag code={CURRENCY_FLAG[currency]} size={18} />;
}

function PrefsMenu() {
  const { currency, setCurrency, language, catalog } = useStore();
  const [open, setOpen] = useState(false);
  // El texto del botón se pinta tras hidratar: la moneda puede venir de una preferencia guardada.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const close = useCallback(() => setOpen(false), []);
  const ref = useOutside(open, close);
  const currencies = [...new Set(catalog.countries.flatMap((c) => c.currencies))];
  const priced = new Set(Object.keys(catalog.robuxLimits));
  return (
    <div className="pop-wrap" ref={ref}>
      <button type="button" className="chip-btn" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((o) => !o)} aria-label={mounted ? `Moneda ${currency}, idioma Español` : "Moneda e idioma"}>
        {mounted ? <CurrencyFlag currency={currency} /> : <Globe size={16} aria-hidden="true" />}
        <span suppressHydrationWarning>{mounted ? currency : ""}</span>
        <span className="chip-btn__sep" aria-hidden="true">·</span>
        <span>ES</span>
        <ChevronDown size={14} aria-hidden="true" />
      </button>
      {open && (
        <div className="pop pop--prefs" role="dialog" aria-label="Moneda e idioma">
          <fieldset>
            <legend>Moneda de los precios</legend>
            {currencies.map((c) => (
              <label key={c} className="radio-row">
                <input type="radio" name="currency" checked={currency === c} onChange={() => setCurrency(c)} />
                <CurrencyFlag currency={c} />
                <span>
                  {c} <small>{CURRENCY_NAMES[c]}</small>
                </span>
                {!priced.has(c) && <em>sin precios aún</em>}
              </label>
            ))}
          </fieldset>
          <fieldset>
            <legend>Idioma</legend>
            <label className="radio-row">
              <input type="radio" name="lang" checked={language === "es"} readOnly />
              <span>Español</span>
            </label>
            <p className="pop__note">Por ahora la tienda está solo en español. Cambiar de moneda no cambia el idioma, y el idioma no decide la moneda.</p>
          </fieldset>
        </div>
      )}
    </div>
  );
}

// ---------- Notificaciones ----------

function NotificationsMenu() {
  const { user } = useStore();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Notification[] | null>(null);
  const close = useCallback(() => setOpen(false), []);
  const ref = useOutside(open, close);
  const pathname = usePathname();

  const load = useCallback(() => {
    if (!user) {
      setItems([]);
      return;
    }
    apiFetch<{ items: Notification[] }>("/api/notifications").then((d) => setItems(d.items)).catch(() => setItems([]));
  }, [user]);

  useEffect(() => {
    load();
  }, [load, pathname]);

  useEffect(() => {
    const onVis = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [load]);

  const unread = items?.filter((n) => n.unread).length ?? 0;
  const urgent = items?.filter((n) => n.kind === "payment" || n.kind === "action") ?? [];
  const rest = items?.filter((n) => n.kind !== "payment" && n.kind !== "action") ?? [];

  return (
    <div className="pop-wrap" ref={ref}>
      <button
        type="button"
        className="icon-btn"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={unread ? `Notificaciones: ${unread} sin leer` : "Notificaciones"}
        onClick={() => {
          setOpen((o) => !o);
          if (!open && unread) apiFetch("/api/notifications", {}).catch(() => {});
        }}
      >
        <Bell size={19} aria-hidden="true" />
        {unread > 0 && <span className="badge" aria-hidden="true">{unread > 9 ? "9+" : unread}</span>}
      </button>
      {open && (
        <div className="pop pop--notes" role="dialog" aria-label="Notificaciones">
          <header className="pop__head">
            <strong>Notificaciones</strong>
          </header>
          {!user ? (
            <div className="pop__empty">
              <p>Entra a tu cuenta para ver avisos de tus pedidos: pagos pendientes, entregas y respuestas del soporte.</p>
              <Link href={`/entrar?next=${encodeURIComponent(pathname)}`} className="btn btn--secondary btn--sm" onClick={close}>Entrar</Link>
            </div>
          ) : items === null ? (
            <p className="pop__empty">Cargando…</p>
          ) : items.length === 0 ? (
            <p className="pop__empty">No tienes avisos. Cuando hagas un pedido verás aquí cada cambio de estado.</p>
          ) : (
            <div className="notes">
              {urgent.length > 0 && <p className="notes__label">Requiere tu acción</p>}
              {[...urgent, ...rest].map((n, i) => (
                <div key={n.id}>
                  {i === urgent.length && urgent.length > 0 && rest.length > 0 && <p className="notes__label">Recientes</p>}
                  <div className={`note ${n.unread ? "is-unread" : ""}`}>
                    <Link href={n.href} className="note__main" onClick={close}>
                      <strong>{n.title}</strong>
                      <small className={n.kind === "payment" || n.kind === "action" ? "is-warn" : ""}>{n.body}</small>
                    </Link>
                    {n.cta && (
                      <Link href={n.href} className="btn btn--primary btn--sm" onClick={close}>
                        {n.cta}
                      </Link>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ---------- Encabezado ----------

const LINKS = [
  { href: "/juegos", label: "Juegos", picker: true },
  { href: "/robux", label: "Robux" },
  { href: "/resenas", label: "Reseñas" },
  { href: "/plus", label: "Plus" },
  { href: "/ayuda", label: "Ayuda" },
];

export function Header() {
  const pathname = usePathname();
  const { cartCount, setCartOpen, user, sessionLoaded, catalog } = useStore();
  const [scrolled, setScrolled] = useState(false);
  const [menu, setMenu] = useState(false);
  const [mobileSearch, setMobileSearch] = useState(false);
  const [picker, setPicker] = useState(false);
  // El encabezado hidrata dentro de Suspense: lo que depende del navegador (sesión, carrito)
  // se muestra solo tras montar, para que el HTML del servidor y el del cliente coincidan.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const onHome = pathname === "/";

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    setMenu(false);
    setMobileSearch(false);
  }, [pathname]);

  return (
    <>
      <header className="hdr" data-solid={!onHome || scrolled || menu}>
        <div className="hdr__in">
          <a className="skip-link" href="#contenido">Saltar al contenido</a>
          <button type="button" className="icon-btn hdr__menu" aria-expanded={menu} aria-controls="menu-lateral" aria-label="Abrir menú" onClick={() => setMenu(true)}>
            <Menu size={20} aria-hidden="true" />
          </button>
          <Brand />
          <nav aria-label="Principal" className="hdr__nav">
            <ul>
              {LINKS.map((l) => (
                <li key={l.href}>
                  {l.picker ? (
                    <button type="button" className={pathname.startsWith("/juegos") ? "is-active" : ""} onClick={() => setPicker(true)} aria-haspopup="dialog">
                      {l.label}
                    </button>
                  ) : (
                    <Link href={l.href} aria-current={pathname === l.href ? "page" : undefined} className={pathname === l.href ? "is-active" : ""}>
                      {l.label}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </nav>
          <div className="hdr__search">
            <SearchBox />
          </div>
          <div className="hdr__tools">
            <button type="button" className="icon-btn hdr__only-m" aria-label="Buscar" onClick={() => setMobileSearch((s) => !s)}>
              <Search size={19} aria-hidden="true" />
            </button>
            <div className="hdr__only-d"><PrefsMenu /></div>
            {mounted ? <NotificationsMenu /> : <span className="icon-btn" aria-hidden="true"><Bell size={19} /></span>}
            <button type="button" className="icon-btn" aria-label={mounted && cartCount ? `Carrito: ${cartCount} productos` : "Carrito"} onClick={() => setCartOpen(true)}>
              <ShoppingBag size={19} aria-hidden="true" />
              {mounted && cartCount > 0 && <span className="badge" aria-hidden="true">{cartCount > 99 ? "99+" : cartCount}</span>}
            </button>
            {mounted && sessionLoaded && (user ? (
              <Link href="/cuenta" className="icon-btn icon-btn--account" aria-label={`Tu cuenta (${user.email})`}>
                <span aria-hidden="true">{user.email[0]!.toUpperCase()}</span>
              </Link>
            ) : (
              <Link href={`/entrar?next=${encodeURIComponent(pathname)}`} className="chip-btn hdr__only-d">
                <LogIn size={16} aria-hidden="true" /> Entrar
              </Link>
            ))}
          </div>
        </div>
        {mobileSearch && (
          <div className="hdr__msearch">
            <SearchBox autoFocus onNavigate={() => setMobileSearch(false)} />
          </div>
        )}
      </header>

      <SideMenu open={menu} onClose={() => setMenu(false)} onGames={() => setPicker(true)} supportHours={catalog.settings.supportHours}>
        <div className="hdr__only-m"><PrefsMenu /></div>
      </SideMenu>

      <GamePicker open={picker} onClose={() => setPicker(false)} />
    </>
  );
}
