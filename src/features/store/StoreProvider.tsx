"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import type { PublicCatalog } from "@/server/services";
import { countStep } from "@/lib/visits";
import type { CountryCode, DeliveryMethodId } from "@/server/domain/catalogSeed";
import type { CurrencyCode } from "@/server/domain/money";
import { track } from "@/lib/analytics";

// Estado del navegador: preferencias, carrito y sesión.
// El carrito solo guarda QUÉ quiere el cliente. Los precios que muestra son orientativos:
// el total real lo calcula el servidor en la cotización.

export type Language = "es";

export interface ItemCartLine {
  kind: "item";
  id: string;
  productKey: string;
  gameSlug: string;
  name: string;
  image: string | null;
  quantity: number;
  maxQuantity: number;
  /** Precio unitario mostrado al añadir (orientativo). */
  shownUnitMinor: number | null;
  shownCurrency: CurrencyCode;
}

export interface RobuxCartLine {
  kind: "robux";
  id: string;
  net: number;
  method: DeliveryMethodId;
  recipient: { userId: number; username: string; displayName: string; avatarUrl: string | null };
  passId: number | null;
  verificationId: string | null;
  gross: number | null;
  shownTotalMinor: number | null;
  shownCurrency: CurrencyCode;
}

export type CartLine = ItemCartLine | RobuxCartLine;

export interface SessionUser {
  email: string;
  username?: string | null;
  hasPassword?: boolean;
  role: string;
}

interface Prefs {
  country: CountryCode;
  currency: CurrencyCode;
  language: Language;
  method: DeliveryMethodId;
  amount: number | null;
}

interface Toast {
  id: number;
  text: string;
  action?: { label: string; onClick: () => void };
}

interface StoreValue extends Prefs {
  catalog: PublicCatalog;
  ready: boolean;
  setCountry(c: CountryCode): void;
  setCurrency(c: CurrencyCode): void;
  setLanguage(l: Language): void;
  setMethod(m: DeliveryMethodId): void;
  setAmount(a: number | null): void;
  // Carrito
  cart: CartLine[];
  cartCount: number;
  addItem(line: Omit<ItemCartLine, "id" | "kind" | "quantity">, quantity?: number): number;
  addRobux(line: Omit<RobuxCartLine, "id" | "kind">): void;
  setQuantity(id: string, q: number): void;
  removeLine(id: string): void;
  clearCart(): void;
  cartOpen: boolean;
  setCartOpen(o: boolean): void;
  // Sesión
  /** Llegó con el enlace de un amigo y aún no tiene cuenta. */
  invite: { discountBps: number } | null;
  user: SessionUser | null;
  sessionLoaded: boolean;
  refreshSession(): Promise<void>;
  // Avisos
  toasts: Toast[];
  toast(text: string, action?: Toast["action"]): void;
  dismissToast(id: number): void;
  // Juegos favoritos y recientes
  favorites: string[];
  toggleFavorite(slug: string): void;
  recentGames: string[];
  rememberGame(slug: string): void;
}

const StoreContext = createContext<StoreValue | null>(null);
const PREFS_KEY = "ds_prefs_v2";
const CART_KEY = "ds_cart_v1";
const FAV_KEY = "ds_fav_games_v1";
const RECENT_KEY = "ds_recent_games_v1";
const VISIT_KEY = "ds_visited";

function suggestCountry(): CountryCode {
  const langs = navigator.languages ?? [navigator.language];
  for (const l of langs) {
    const region = l.split("-")[1]?.toUpperCase();
    if (region === "CO" || region === "MX" || region === "AR") return region;
    // Sin moneda propia en la tienda: ven los precios en USDT.
    if (region === "PE" || region === "CL" || region === "BR") return "GL";
  }
  return "CO";
}

/**
 * El país tiene que aceptar la moneda: de él dependen los medios de pago (Nequi, Wompi y la transferencia solo
 * existen en Colombia con COP). Se conserva el país si acepta la moneda; si no, el primero que la usa.
 */
function countryForCurrency(countries: PublicCatalog["countries"], currency: CurrencyCode, current: CountryCode): CountryCode {
  if (countries.find((c) => c.code === current)?.currencies.includes(currency)) return current;
  return countries.find((c) => c.currencies.includes(currency))?.code ?? current;
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* almacenamiento bloqueado */
  }
}

const isLine = (x: unknown): x is CartLine =>
  !!x && typeof x === "object" && ((x as CartLine).kind === "item" || (x as CartLine).kind === "robux") && typeof (x as CartLine).id === "string";

export function StoreProvider({ catalog, initialCurrency = "COP", children }: { catalog: PublicCatalog; initialCurrency?: CurrencyCode; children: ReactNode }) {
  // La moneda inicial es la de la cookie que también lee el servidor: así lo que se dibuja en el servidor y
  // en el navegador coincide (evita el error de hidratación al cambiar de moneda).
  const [prefs, setPrefs] = useState<Prefs>(() => ({ country: catalog.countries.find((c) => c.currencies.includes(initialCurrency))?.code ?? "CO", currency: initialCurrency, language: "es", method: "gamepass", amount: null }));
  const [cart, setCart] = useState<CartLine[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<SessionUser | null>(null);
  const [invite, setInvite] = useState<{ discountBps: number } | null>(null);
  const [sessionLoaded, setSessionLoaded] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [recentGames, setRecentGames] = useState<string[]>([]);
  const toastId = useRef(0);

  useEffect(() => {
    const saved = readJson<Partial<Prefs> | null>(PREFS_KEY, null);
    if (saved) {
      const country = catalog.countries.find((c) => c.code === saved.country);
      if (country) {
        // La moneda es una preferencia propia: se respeta aunque el idioma o el país sugieran otra.
        const currency = saved.currency && catalog.countries.some((c) => c.currencies.includes(saved.currency!)) ? saved.currency : country.currencies[0]!;
        setPrefs((p) => ({
          ...p,
          // Arregla preferencias guardadas incoherentes (p. ej. país Brasil con moneda COP).
          country: countryForCurrency(catalog.countries, currency, country.code),
          currency,
          // «delivery»: la clave anterior guardaba Grupo aunque nadie lo hubiera elegido.
          method: (saved as { delivery?: string }).delivery === "group" ? "group" : "gamepass",
        }));
      }
    } else if (!/(?:^|;\s*)ds_currency=/.test(document.cookie)) {
      // Sugerencia de país solo en la primera visita (sin moneda elegida); nunca cambia una compra en curso.
      const c = catalog.countries.find((x) => x.code === suggestCountry());
      if (c) setPrefs((p) => ({ ...p, country: c.code, currency: c.currencies[0]! }));
    }
    const savedCart = readJson<unknown[]>(CART_KEY, []);
    if (Array.isArray(savedCart)) setCart(savedCart.filter(isLine).slice(0, 30));
    setFavorites(readJson<string[]>(FAV_KEY, []).filter((x) => typeof x === "string").slice(0, 50));
    setRecentGames(readJson<string[]>(RECENT_KEY, []).filter((x) => typeof x === "string").slice(0, 8));
    try {
      if (localStorage.getItem(VISIT_KEY)) track("repeat_visit");
      localStorage.setItem(VISIT_KEY, "1");
    } catch {}
    setReady(true);
  }, [catalog.countries]);

  useEffect(() => {
    if (ready) writeJson(PREFS_KEY, { country: prefs.country, currency: prefs.currency, language: prefs.language, delivery: prefs.method });
  }, [prefs.country, prefs.currency, prefs.language, prefs.method, ready]);

  useEffect(() => {
    if (!window.location.pathname.startsWith("/admin")) countStep("visit");
  }, []);

  useEffect(() => {
    if (ready) writeJson(CART_KEY, cart);
  }, [cart, ready]);

  // El servidor necesita la moneda para calcular precios: viaja en una cookie (solo la preferencia, nada más).
  const router = useRouter();
  const lastCurrency = useRef<string | null>(null);
  useEffect(() => {
    if (!ready) return;
    document.cookie = `ds_currency=${prefs.currency}; path=/; max-age=31536000; samesite=lax`;
    if (lastCurrency.current && lastCurrency.current !== prefs.currency) router.refresh();
    lastCurrency.current = prefs.currency;
  }, [prefs.currency, ready, router]);

  // El carrito se sincroniza entre pestañas.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === CART_KEY) setCart(readJson<unknown[]>(CART_KEY, []).filter(isLine));
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const refreshSession = useCallback(async () => {
    try {
      const r = await fetch("/api/me", { cache: "no-store" });
      const d = (await r.json()) as { user: SessionUser | null; invite?: { discountBps: number } | null };
      setUser(d.user);
      setInvite(d.invite ?? null);
    } catch {
      setUser(null);
    } finally {
      setSessionLoaded(true);
    }
  }, []);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  const toast = useCallback((text: string, action?: Toast["action"]) => {
    const id = ++toastId.current;
    setToasts((t) => [...t.slice(-2), { id, text, action }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
  }, []);

  const setCountry = useCallback(
    (code: CountryCode) => {
      const c = catalog.countries.find((x) => x.code === code);
      if (!c) return;
      setPrefs((p) => ({ ...p, country: code, currency: c.currencies.includes(p.currency) ? p.currency : c.currencies[0]!, amount: null }));
      track("country_changed", { country: code });
    },
    [catalog.countries],
  );

  const addItem = useCallback<StoreValue["addItem"]>((line, quantity = 1) => {
    let result = 0;
    setCart((list) => {
      const existing = list.find((l): l is ItemCartLine => l.kind === "item" && l.productKey === line.productKey);
      if (existing) {
        const q = Math.min(existing.maxQuantity, existing.quantity + quantity);
        result = q;
        return list.map((l) => (l === existing ? { ...existing, quantity: q, shownUnitMinor: line.shownUnitMinor, shownCurrency: line.shownCurrency } : l));
      }
      result = Math.min(line.maxQuantity, quantity);
      return [...list, { ...line, kind: "item", id: crypto.randomUUID(), quantity: result }];
    });
    track("add_to_cart", { product: line.productKey });
    return result;
  }, []);

  const addRobux = useCallback<StoreValue["addRobux"]>((line) => {
    setCart((list) => [
      // Una sola línea de Robux por destinatario y método: no se mezclan pases ni cuentas.
      ...list.filter((l) => !(l.kind === "robux" && l.recipient.userId === line.recipient.userId && l.method === line.method)),
      { ...line, kind: "robux", id: crypto.randomUUID() },
    ]);
    track("add_to_cart", { robux: line.net });
  }, []);

  const toggleFavorite = useCallback((slug: string) => {
    setFavorites((f) => {
      const next = f.includes(slug) ? f.filter((x) => x !== slug) : [slug, ...f];
      writeJson(FAV_KEY, next);
      return next;
    });
  }, []);

  const rememberGame = useCallback((slug: string) => {
    setRecentGames((r) => {
      const next = [slug, ...r.filter((x) => x !== slug)].slice(0, 8);
      writeJson(RECENT_KEY, next);
      return next;
    });
  }, []);

  const value = useMemo<StoreValue>(
    () => ({
      ...prefs,
      catalog,
      ready,
      setCountry,
      setCurrency: (currency) => setPrefs((p) => ({ ...p, currency, country: countryForCurrency(catalog.countries, currency, p.country), amount: null })),
      setLanguage: (language) => setPrefs((p) => ({ ...p, language })),
      setMethod: (method) => {
        setPrefs((p) => ({ ...p, method }));
        track("delivery_method_selected", { method });
      },
      setAmount: (amount) => {
        setPrefs((p) => ({ ...p, amount }));
        if (amount) track("package_selected", { amount });
      },
      cart,
      cartCount: cart.reduce((n, l) => n + (l.kind === "item" ? l.quantity : 1), 0),
      addItem,
      addRobux,
      setQuantity: (id, q) =>
        setCart((list) => list.map((l) => (l.id === id && l.kind === "item" ? { ...l, quantity: Math.max(1, Math.min(l.maxQuantity, q)) } : l))),
      removeLine: (id) => setCart((list) => list.filter((l) => l.id !== id)),
      clearCart: () => setCart([]),
      cartOpen,
      setCartOpen,
      invite,
      user,
      sessionLoaded,
      refreshSession,
      toasts,
      toast,
      dismissToast: (id) => setToasts((t) => t.filter((x) => x.id !== id)),
      favorites,
      toggleFavorite,
      recentGames,
      rememberGame,
    }),
    [prefs, catalog, ready, setCountry, cart, addItem, addRobux, cartOpen, user, invite, sessionLoaded, refreshSession, toasts, toast, favorites, toggleFavorite, recentGames, rememberGame],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreValue {
  const v = useContext(StoreContext);
  if (!v) throw new Error("useStore fuera de StoreProvider");
  return v;
}

export function findPrice(catalog: PublicCatalog, amount: number, method: DeliveryMethodId, currency: CurrencyCode) {
  return catalog.packages.find((p) => p.amount === amount && p.method === method && p.currency === currency) ?? null;
}

/** Llamada JSON al propio servidor con errores legibles. */
export async function apiFetch<T>(url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method: body === undefined ? "GET" : "POST",
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  const data = (await res.json().catch(() => ({}))) as T & { message?: string; error?: string; fields?: Record<string, string> };
  if (!res.ok) {
    const err = new Error(data.message ?? (data.fields ? Object.values(data.fields)[0] : null) ?? "No se pudo completar. Intenta de nuevo.") as Error & { status: number; data: unknown };
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}
