"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowRight, BadgeCheck, Check, CheckCircle2, Clock, Lock, Pencil, Receipt, ShoppingCart, Sparkles, TrendingDown, Wallet } from "lucide-react";
import { RobloxAvatar, RobloxUserLookup, type RobloxRecipient } from "@/components/roblox/RobloxUserLookup";
import { apiFetch, useStore } from "@/features/store/StoreProvider";
import { LoginForm } from "@/components/account/LoginForm";
import { Money } from "@/components/ui/Money";
import { Robux, RobuxIcon } from "@/components/ui/RobuxIcon";
import { CURRENCY_EXPONENT, formatRobux, type CurrencyCode } from "@/server/domain/money";
import type { RobuxQuote } from "@/server/domain/robux";
import type { VerificationResult } from "@/server/robux";
import { relativeTime } from "@/features/activity/useActivity";
import { PassChecker, PassIcon } from "./PassChecker";
import { GroupGate, useGroupCheck } from "./GroupGate";

type Recipient = RobloxRecipient;
type Method = "group" | "gamepass";
type Pack = { net: number; totalMinor: number; discountMinor: number; gross: number | null };
interface Storefront {
  packs: Record<Method, Pack[]> | null;
  limits: { min: number; max: number } | null;
  perThousand: Record<Method, number> | null;
  tiers: Record<Method, Array<{ fromRobux: number; perThousand: number }>> | null;
  deliveredCount: number;
  recent: Array<{ name: string; avatar: string; net: number; method: Method; at: string; demo: boolean }>;
  reviews: { count: number; avg: number | null; demo: boolean };
  cashbackBps: number;
  member: boolean;
}
type Saved = { userId: number; username: string; displayName: string; avatarUrl: string; lastUsed: string };

const fmtInt = (s: string) => s.replace(/\D/g, "").slice(0, 9);
/** Presupuesto tal como lo escribe la persona, en unidades normales (153 o 153,50), con los decimales de su moneda. */
function fmtBudget(s: string, exp: number): string {
  if (!exp) return fmtInt(s);
  const [int = "", ...rest] = s.replace(/[^\d.,]/g, "").split(/[.,]/);
  return rest.length ? `${int.slice(0, 9)},${rest.join("").slice(0, exp)}` : int.slice(0, 9);
}
/** Presupuesto escrito → unidades mínimas (centavos) que espera el servidor. */
const budgetToMinor = (s: string, exp: number) => Math.round(Number(s.replace(",", ".")) * 10 ** exp);
/** Total del servidor (unidades mínimas) → texto para la casilla: 153 o 152,50. */
const minorToBudget = (minor: number, exp: number) => (exp ? (minor / 10 ** exp).toFixed(exp).replace(/\.0+$/, "").replace(".", ",") : String(minor));
const METHOD_ART: Record<Method, string> = { group: "/img/method-group.webp", gamepass: "/img/method-gamepass.webp" };

// Cantidad ⇄ presupuesto con cálculo en el servidor (el navegador nunca decide el precio).
function useQuote(method: Method, currency: CurrencyCode, initial: number) {
  const exp = CURRENCY_EXPONENT[currency] ?? 0;
  const [robux, setRobux] = useState(String(initial));
  const [budget, setBudget] = useState("");
  const [last, setLast] = useState<"robux" | "budget">("robux");
  const [quote, setQuote] = useState<RobuxQuote | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const value = last === "robux" ? Number(robux) : budgetToMinor(budget, exp);
    if (!value) {
      setQuote(null);
      return;
    }
    const ctl = new AbortController();
    const t = window.setTimeout(async () => {
      setLoading(true);
      try {
        const r = await fetch("/api/robux/calc", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ method, currency, by: last, value }), signal: ctl.signal });
        const d = await r.json();
        if (!r.ok) {
          setErr(d.message ?? "No se pudo calcular");
          setQuote(null);
        } else {
          setErr(null);
          setQuote(d.quote);
          if (last === "robux") setBudget(minorToBudget(d.quote.totalMinor, exp));
          else setRobux(String(d.quote.net));
        }
      } catch {
        /* cancelado */
      } finally {
        setLoading(false);
      }
    }, 180);
    return () => {
      ctl.abort();
      window.clearTimeout(t);
    };
  }, [robux, budget, last, method, currency, exp]);

  return {
    robux, budget, quote, err, loading, last,
    setRobux: (v: string) => { setRobux(fmtInt(v)); setLast("robux"); },
    setBudget: (v: string) => { setBudget(fmtBudget(v, exp)); setLast("budget"); },
  };
}

// Deslizador en escala logarítmica: 200 a 100.000 con el mismo recorrido para cantidades chicas y grandes.
const toSlider = (n: number, min: number, max: number) => Math.round((Math.log(n / min) / Math.log(max / min)) * 1000);
const fromSlider = (v: number, min: number, max: number) => {
  const raw = min * Math.pow(max / min, v / 1000);
  const step = raw < 1000 ? 50 : raw < 10_000 ? 100 : 1000;
  return Math.max(min, Math.min(max, Math.round(raw / step) * step));
};

const RECIPIENT_KEY = "ds_robux_recipient";

function Section({ n, title, done, locked, children, aside }: { n: number; title: string; done: boolean; locked?: boolean; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <section id={`paso-${n}`} className={`bstep ${done ? "is-done" : ""} ${locked ? "is-locked" : ""}`} aria-disabled={locked || undefined}>
      <header className="bstep__head">
        <span className="bstep__n" aria-hidden="true">{done ? <Check size={15} /> : n}</span>
        <h2>{title}</h2>
        {aside}
      </header>
      <div className="bstep__body">{children}</div>
    </section>
  );
}

export function RobuxFlow() {
  const router = useRouter();
  const { currency, catalog, user, sessionLoaded, addRobux, toast, setCartOpen } = useStore();
  const params = useSearchParams();
  const [method, setMethod] = useState<Method>(params.get("method") === "group" ? "group" : "gamepass");
  const q = useQuote(method, currency, Number(params.get("net")) || 1_000);
  const [store, setStore] = useState<Storefront | null>(null);
  const [recipient, setRecipient] = useState<Recipient | null>(null);
  const [verification, setVerification] = useState<VerificationResult | null>(null);
  const [saved, setSaved] = useState<Saved[]>([]);

  useEffect(() => {
    fetch(`/api/robux/store?currency=${currency}`).then((r) => r.json()).then(setStore).catch(() => setStore(null));
  }, [currency, user]);
  useEffect(() => {
    if (!user) return setSaved([]);
    apiFetch<{ recipients: Saved[] }>("/api/me/recipients").then((d) => setSaved(d.recipients)).catch(() => setSaved([]));
  }, [user]);

  // Si la persona sale a Roblox o entra con Google y vuelve, encuentra lo que había elegido.
  useEffect(() => {
    try {
      const r = JSON.parse(sessionStorage.getItem(RECIPIENT_KEY) ?? "null") as Recipient | null;
      if (r && typeof r.userId === "number" && typeof r.username === "string") setRecipient(r);
    } catch { /* sin almacenamiento */ }
  }, []);
  const choose = (r: Recipient | null) => {
    setRecipient(r);
    try { if (r) sessionStorage.setItem(RECIPIENT_KEY, JSON.stringify(r)); else sessionStorage.removeItem(RECIPIENT_KEY); } catch { /* sin almacenamiento */ }
  };

  const quote = q.quote;
  useEffect(() => {
    if (!quote) return;
    const u = new URL(window.location.href);
    if (u.searchParams.get("net") === String(quote.net) && u.searchParams.get("method") === method) return;
    u.searchParams.set("net", String(quote.net));
    u.searchParams.set("method", method);
    window.history.replaceState(null, "", u);
  }, [quote, method]);
  // Cambiar cantidad, método o destinatario invalida el pase verificado (el servidor también lo exige).
  useEffect(() => setVerification(null), [quote?.net, method, recipient?.userId]);

  const limits = store?.limits ?? catalog.robuxLimits[currency] ?? null;
  const packs = store?.packs?.[method] ?? [];
  const tier = store?.tiers?.[method]?.[0] ?? null;
  const toTier = tier && quote && quote.net < tier.fromRobux ? tier.fromRobux - quote.net : 0;
  const cashback = quote && store ? Math.floor((quote.totalMinor * store.cashbackBps) / 10_000) : 0;
  const group = useGroupCheck(method === "group" && user && recipient ? recipient.userId : null);
  const groupReady = group.data?.status === "ready";
  const ready = !!quote && !!recipient && (method === "group" ? groupReady : !!verification);
  const step = !quote ? 1 : !recipient ? 3 : (method === "gamepass" ? !verification : !groupReady) ? 4 : 5;

  // Qué falta para pagar y en qué paso está.
  const missing = ready ? null
    : !quote ? { text: "Elige cuántos Robux", n: 1 }
    : !user ? { text: "Falta tu correo", n: 3 }
    : !recipient ? { text: "Falta tu usuario de Roblox", n: 3 }
    : method === "gamepass" ? { text: "Falta tu pase", n: 4 }
    : { text: "Faltan los 14 días en el grupo", n: 4 };
  const goToMissing = (n: number) => {
    const el = document.getElementById(`paso-${n}`);
    el?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    el?.querySelector<HTMLElement>(".bstep__body input:not([type=hidden]):not([tabindex='-1']), .bstep__body button")?.focus({ preventScroll: true });
  };

  const addLine = () => {
    if (!quote || !recipient) return;
    addRobux({
      net: quote.net,
      method,
      recipient: { userId: recipient.userId, username: recipient.username, displayName: recipient.displayName, avatarUrl: recipient.avatarUrl },
      passId: verification?.pass.passId ?? null,
      verificationId: verification?.verificationId ?? null,
      gross: quote.gross,
      shownTotalMinor: quote.totalMinor,
      shownCurrency: currency,
    });
  };

  // Con pocas entregas no se repiten: la barra se queda quieta. La copia solo sirve para que la animación no tenga corte.
  const loop = (store?.recent.length ?? 0) >= 5;
  const recent = loop ? [...store!.recent, ...store!.recent] : (store?.recent ?? []);

  if (!catalog.robuxLimits[currency]) {
    return <div className="notice">Aún no hay precios de Robux en {currency}. Cambia la moneda a COP en el selector de arriba.</div>;
  }

  return (
    <div className="rb">
      <header className="rb__hero">
        <div className="rb__copy">
          <p className="eyebrow">Dussets · Robux</p>
          <h1>Robux a tu cuenta, <span className="chrome-text">sin adivinar nada.</span></h1>
          <p className="muted">Arma tu pedido en cuatro pasos. Antes de cobrarte, leemos tu pase en Roblox y te decimos si el precio es el correcto.</p>
          <ul className="rb__facts">
            <li><BadgeCheck size={16} aria-hidden="true" /> Pase verificado antes de pagar</li>
            <li><TrendingDown size={16} aria-hidden="true" /> {store?.tiers?.gamepass?.[0] ? <>Desde {formatRobux(store.tiers.gamepass[0].fromRobux)}: <Money minor={store.tiers.gamepass[0].perThousand} currency={currency} /> por 1.000</> : "Precio fijo por Robux"}</li>
            <li><Clock size={16} aria-hidden="true" /> Estado de tu pedido en tiempo real</li>
          </ul>
        </div>
        <Image className="rb__art" src="/img/pack-stack.webp" alt="" width={520} height={520} priority sizes="(max-width: 900px) 60vw, 420px" />
      </header>

      {store?.recent.length ? (
        <div className="rb__ticker" aria-label="Entregas recientes">
          <span className="rb__ticker-label"><span className="dot" aria-hidden="true" /> Entregas recientes</span>
          <div className={`rb__ticker-track ${loop ? "" : "is-still"}`}>
            <ul>
              {recent.map((r, i) => (
                <li key={i} aria-hidden={i >= (store?.recent.length ?? 0) || undefined}>
                  <RobloxAvatar r={{ username: r.name, avatarUrl: r.avatar }} size={26} />
                  <strong>{r.name}</strong> recibió <Robux amount={r.net} size={12} /> <span className="muted">· {relativeTime(r.at)}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}

      <div className="rb__grid">
        <div className="rb__builder">
          <Section n={1} title="¿Cuántos Robux?" done={!!quote}>
            <div className="amount">
              <div className="amount__big">
                <RobuxIcon size={34} />
                <input inputMode="numeric" value={q.robux} onChange={(e) => q.setRobux(e.target.value)} aria-label="Robux que recibes" />
                <span className="muted">Robux</span>
              </div>
              {limits && (
                <input
                  type="range"
                  className="amount__range"
                  min={0}
                  max={1000}
                  value={toSlider(Math.max(limits.min, Math.min(limits.max, Number(q.robux) || limits.min)), limits.min, limits.max)}
                  onChange={(e) => q.setRobux(String(fromSlider(Number(e.target.value), limits.min, limits.max)))}
                  aria-label="Elegir cantidad"
                />
              )}
              <div className="amount__chips" role="radiogroup" aria-label="Cantidades rápidas">
                {packs.map((p) => (
                  <button key={p.net} type="button" role="radio" aria-checked={quote?.net === p.net} className={`qpick ${quote?.net === p.net ? "is-on" : ""}`} onClick={() => q.setRobux(String(p.net))}>
                    <strong>{formatRobux(p.net)}</strong>
                    <small><Money minor={p.totalMinor} currency={currency} /></small>
                    {p.discountMinor > 0 && <em>Precio rebajado</em>}
                  </button>
                ))}
              </div>
              <label className="amount__budget">
                <span>O dime cuánto quieres gastar</span>
                <span className="amount__budget-in"><span className="muted">$</span><input inputMode={CURRENCY_EXPONENT[currency] ? "decimal" : "numeric"} value={q.budget} onChange={(e) => q.setBudget(e.target.value)} aria-label={`Presupuesto en ${currency}`} /><span className="muted">{currency}</span></span>
              </label>
              {q.err ? (
                <p className="field__error" role="alert">{q.err}</p>
              ) : toTier > 0 && tier ? (
                <p className="amount__hint"><Sparkles size={15} aria-hidden="true" /> Te faltan <strong>{formatRobux(toTier)} Robux</strong> para pagar <Money minor={tier.perThousand} currency={currency} /> por cada 1.000. <button type="button" className="link-btn" onClick={() => q.setRobux(String(tier.fromRobux))}>Subir a {formatRobux(tier.fromRobux)}</button></p>
              ) : quote && quote.discountMinor > 0 ? (
                <p className="amount__hint is-ok"><CheckCircle2 size={15} aria-hidden="true" /> Precio rebajado aplicado: ahorras <Money minor={quote.discountMinor} currency={currency} />.</p>
              ) : null}
            </div>
          </Section>

          <Section n={2} title="¿Cómo los recibes?" done={!!quote} locked={!quote}>
            <div className="ways" role="radiogroup" aria-label="Método de entrega">
              {(["gamepass", "group"] as const).map((m) => (
                <button key={m} type="button" role="radio" aria-checked={method === m} className={`way ${method === m ? "is-on" : ""}`} onClick={() => setMethod(m)}>
                  <Image src={METHOD_ART[m]} alt="" width={320} height={170} className="way__art" sizes="(max-width: 700px) 90vw, 300px" />
                  <span className="way__body">
                    <strong>{m === "gamepass" ? "Gamepass" : "Grupo"} {method === m && <Check size={16} aria-hidden="true" />}</strong>
                    <small>{m === "gamepass" ? "Un pase es un artículo de tu juego. Nosotros lo compramos y así Roblox te da los Robux. Te guiamos paso a paso." : "Más barato, solo si ya llevas 14 días en nuestro grupo de Roblox."}</small>
                    {store?.perThousand && (
                      <span className="way__price">
                        <Money minor={store.perThousand[m]} currency={currency} /> por 1.000
                        {store.tiers?.[m]?.[0] && <> · <Money minor={store.tiers[m][0].perThousand} currency={currency} /> desde {formatRobux(store.tiers[m][0].fromRobux)}</>}
                      </span>
                    )}
                  </span>
                </button>
              ))}
            </div>
          </Section>

          <Section
            n={3}
            title="¿Para qué cuenta de Roblox?"
            done={!!recipient}
            locked={!quote}
            aside={recipient ? <button type="button" className="mini-btn" onClick={() => choose(null)}><Pencil size={13} aria-hidden="true" /> Cambiar</button> : null}
          >
            {!user ? (
              sessionLoaded && (
                <div className="bstep__login">
                  <p className="muted"><Lock size={14} aria-hidden="true" /> No necesitas registrarte: con tu correo basta. Lo que elegiste se conserva.</p>
                  <LoginForm compact guest onDone={() => {}} />
                </div>
              )
            ) : recipient ? (
              <div className="whom">
                <RobloxAvatar r={recipient} size={56} />
                <div><strong>{recipient.displayName}</strong><span className="muted">@{recipient.username}</span></div>
              </div>
            ) : (
              <>
                <RobloxUserLookup label="Usuario de Roblox" note="Es la cuenta que recibe los Robux. Nunca pedimos su contraseña." onConfirm={choose} compact />
                {saved.length > 0 && (
                  <div className="whom__saved">
                    <span className="muted">Usadas antes:</span>
                    {saved.map((s) => (
                      <button key={s.userId} type="button" className="whom__chip" onClick={() => choose({ ...s, mode: "live" })}>
                        <RobloxAvatar r={s} size={24} /> @{s.username}
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </Section>

          {method === "gamepass" ? (
            <Section n={4} title="Tu pase" done={!!verification} locked={!recipient || !quote} aside={verification ? <button type="button" className="mini-btn" onClick={() => setVerification(null)}><Pencil size={13} aria-hidden="true" /> Cambiar</button> : null}>
              {recipient && quote ? (
                verification ? (
                  <div className="whom">
                    <PassIcon src={verification.pass.iconUrl} size={56} />
                    <div><strong>{verification.pass.name}</strong><span className="muted">{verification.pass.experienceName ?? "Pase verificado"} · <Robux amount={verification.required} size={12} /> · Público{verification.pass.minimumAge != null ? ` ${verification.pass.minimumAge}+` : ""}</span></div>
                    <span className="tag tag--ok"><CheckCircle2 size={13} aria-hidden="true" /> Verificado</span>
                  </div>
                ) : (
                  <PassChecker net={quote.net} recipient={recipient} onVerified={setVerification} />
                )
              ) : (
                <p className="muted">Cuando elijas la cuenta, buscamos sus pases en Roblox.</p>
              )}
            </Section>
          ) : (
            <Section n={4} title="14 días en el grupo" done={groupReady}>
              <GroupGate username={recipient?.username ?? null} check={group} onUseGamepass={() => setMethod("gamepass")} />
            </Section>
          )}
        </div>

        <aside className="rb__side">
          <div className="receipt" aria-live="polite">
            <div className="receipt__head">
              <span><Receipt size={15} aria-hidden="true" /> Tu recibo</span>
              <span className="muted">Paso {Math.min(step, 4)} de 4</span>
            </div>
            <div className="receipt__amount">
              <RobuxIcon size={26} />
              <strong>{quote ? formatRobux(quote.net) : "—"}</strong>
              <span>Robux</span>
            </div>
            <dl className="receipt__rows">
              <div><dt>Entrega</dt><dd>{method === "gamepass" ? "Gamepass" : "Grupo"}</dd></div>
              {quote?.gross != null && <div><dt>Precio del pase</dt><dd><Robux amount={quote.gross} size={12} /></dd></div>}
              <div><dt>Cuenta</dt><dd>{recipient ? `@${recipient.username}` : <span className="muted">Por elegir</span>}</dd></div>
              {method === "group" && <div><dt>Grupo</dt><dd>{groupReady ? <span className="is-ok"><Check size={13} aria-hidden="true" /> 14 días cumplidos</span> : <span className="muted">{group.data?.status === "waiting" ? `Faltan ${group.data.daysLeft} días` : "Por revisar"}</span>}</dd></div>}
              {method === "gamepass" && <div><dt>Pase</dt><dd>{verification ? <span className="is-ok"><Check size={13} aria-hidden="true" /> Verificado</span> : <span className="muted">Por verificar</span>}</dd></div>}
            </dl>
            <div className="receipt__cut" aria-hidden="true" />
            <dl className="receipt__rows">
              <div><dt>Subtotal</dt><dd>{quote ? <Money minor={quote.subtotalMinor} currency={currency} /> : "—"}</dd></div>
              {quote && quote.discountMinor > 0 && <div className="is-ok"><dt>Precio rebajado</dt><dd>−<Money minor={quote.discountMinor} currency={currency} /></dd></div>}
              {cashback > 0 && <div><dt><Wallet size={13} aria-hidden="true" /> Te devolvemos</dt><dd>+<Money minor={cashback} currency={currency} /></dd></div>}
            </dl>
            <div className="receipt__total"><span>Total</span><strong>{quote ? <Money minor={quote.totalMinor} currency={currency} /> : "—"}</strong></div>
            <button type="button" className="btn btn--primary btn--block" onClick={() => { if (missing) return goToMissing(missing.n); addLine(); router.push("/checkout"); }}>
              {missing ? missing.text : "Pagar"} <ArrowRight size={17} aria-hidden="true" />
            </button>
            {ready && (
              <button type="button" className="btn btn--secondary btn--block" onClick={() => { addLine(); toast("Robux en tu carrito", { label: "Ver carrito", onClick: () => setCartOpen(true) }); }}>
                <ShoppingCart size={16} aria-hidden="true" /> Guardar en el carrito
              </button>
            )}
            <p className="receipt__fine">El cargo del medio de pago (si lo hay) y tu saldo se ven antes de pagar. {store?.member ? "Precio Plus aplicado." : <><Link href="/plus" className="link">Con Plus</Link> pagas el precio rebajado desde 1.000.</>}</p>
          </div>
          {store?.reviews.count ? (
            <Link href="/resenas" className="rb__rating">
              <span className="stars" aria-hidden="true">★★★★★</span>
              <span><strong>{store.reviews.avg?.toLocaleString("es-CO")} de 5</strong> · {store.reviews.count} reseñas</span>
            </Link>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
