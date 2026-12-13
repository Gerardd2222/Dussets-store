"use client";

import Link from "next/link";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle, ArrowLeft, ArrowRight, BadgeCheck, Check, CheckCircle2, ChevronRight, Copy, ExternalLink, FlaskConical, Flame, Headphones,
  Loader2, Lock, RefreshCw, Search, ShieldQuestion, ShoppingCart, Star, Ticket, Users, Wallet,
} from "lucide-react";
import { RobloxAvatar, RobloxUserLookup, type RobloxRecipient } from "@/components/roblox/RobloxUserLookup";
import { apiFetch, useStore } from "@/features/store/StoreProvider";
import { LoginForm } from "@/components/account/LoginForm";
import { Money } from "@/components/ui/Money";
import { Dialog } from "@/components/ui/Dialog";
import { Flag } from "@/components/ui/Flag";
import { Robux, RobuxIcon } from "@/components/ui/RobuxIcon";
import { formatRobux } from "@/server/domain/money";
import type { RobuxQuote } from "@/server/domain/robux";
import type { PassCandidate, VerificationResult } from "@/server/robux";
import { relativeTime } from "@/features/activity/useActivity";

type Recipient = RobloxRecipient;
type Method = "group" | "gamepass";
type Pack = { net: number; totalMinor: number; discountMinor: number; gross: number | null };
interface Storefront {
  packs: Record<Method, Pack[]> | null;
  limits: { min: number; max: number } | null;
  perThousand: Record<Method, number> | null;
  popular: number | null;
  deliveredCount: number;
  recent: Array<{ name: string; avatar: string; net: number; method: Method; at: string; demo: boolean }>;
  reviews: { count: number; avg: number | null; demo: boolean };
  cashbackBps: number;
}
type Saved = { userId: number; username: string; displayName: string; avatarUrl: string; lastUsed: string };

const fmtInt = (s: string) => s.replace(/\D/g, "").slice(0, 9);

function CopyBtn({ text }: { text: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button type="button" className="mini-btn" onClick={() => navigator.clipboard?.writeText(text).then(() => { setOk(true); setTimeout(() => setOk(false), 1500); }).catch(() => {})}>
      {ok ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />} {ok ? "Copiado" : "Copiar"}
    </button>
  );
}

function PassIcon({ src, size = 56 }: { src: string | null | undefined; size?: number }) {
  const [bad, setBad] = useState(false);
  if (!src || bad) return <span className="pass-ico pass-ico--ph" style={{ width: size, height: size }} aria-hidden="true"><Ticket size={size / 2.6} /></span>;
  // eslint-disable-next-line @next/next/no-img-element
  return <img className="pass-ico" src={src} alt="" width={size} height={size} onError={() => setBad(true)} />;
}

// ---------- Elegir cantidad ----------

function useQuote(method: Method, currency: string, initial: number) {
  const [robux, setRobux] = useState(String(initial));
  const [budget, setBudget] = useState("");
  const [last, setLast] = useState<"robux" | "budget">("robux");
  const [quote, setQuote] = useState<RobuxQuote | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const value = Number(last === "robux" ? robux : budget);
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
          if (last === "robux") setBudget(String(d.quote.totalMinor));
          else setRobux(String(d.quote.net));
        }
      } catch {
        /* cancelado */
      } finally {
        setLoading(false);
      }
    }, 200);
    return () => {
      ctl.abort();
      window.clearTimeout(t);
    };
  }, [robux, budget, last, method, currency]);

  return {
    robux, budget, quote, err, loading, last,
    setRobux: (v: string) => { setRobux(fmtInt(v)); setLast("robux"); },
    setBudget: (v: string) => { setBudget(fmtInt(v)); setLast("budget"); },
  };
}

function PackGrid({ packs, selected, onPick, popular, currency }: { packs: Pack[]; selected: number | null; onPick: (n: number) => void; popular: number | null; currency: "COP" }) {
  const best = packs.reduce<Pack | null>((b, p) => (p.discountMinor > 0 && (!b || p.totalMinor / p.net < b.totalMinor / b.net) ? p : b), null);
  return (
    <div className="rpacks" role="radiogroup" aria-label="Paquetes de Robux">
      {packs.map((p) => {
        const on = selected === p.net;
        const pct = p.discountMinor > 0 ? Math.round((p.discountMinor / (p.totalMinor + p.discountMinor)) * 100) : 0;
        return (
          <button key={p.net} type="button" role="radio" aria-checked={on} className={`rpack ${on ? "is-on" : ""}`} onClick={() => onPick(p.net)}>
            {popular === p.net && <span className="rpack__badge"><Flame size={12} aria-hidden="true" /> Popular</span>}
            {best?.net === p.net && popular !== p.net && <span className="rpack__badge rpack__badge--best"><Star size={12} aria-hidden="true" /> Mejor valor</span>}
            {on && <span className="rpack__check" aria-hidden="true"><Check size={13} /></span>}
            <strong>{formatRobux(p.net)}</strong>
            <small>ROBUX</small>
            <span className="rpack__price"><Money minor={p.totalMinor} currency={currency} />{pct > 0 && <em>−{pct}%</em>}</span>
            <RobuxIcon size={46} className="rpack__ghost" />
          </button>
        );
      })}
    </div>
  );
}

// ---------- Entrega por Gamepass: buscar, verificar y corregir el pase ----------

function GamepassStep({ net, recipient, onVerified }: { net: number; recipient: Recipient; onVerified: (v: VerificationResult) => void }) {
  const [state, setState] = useState<"searching" | "done" | "error">("searching");
  const [passes, setPasses] = useState<PassCandidate[]>([]);
  const [required, setRequired] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pasted, setPasted] = useState("");
  const [checking, setChecking] = useState<number | string | null>(null);
  const [last, setLast] = useState<VerificationResult | null>(null);
  const [lastTarget, setLastTarget] = useState<{ pass: number | string; universeId?: number } | null>(null);
  const [checks, setChecks] = useState(0);
  const [browse, setBrowse] = useState(false);

  const search = useCallback(async () => {
    setState("searching");
    setErr(null);
    try {
      const d = await apiFetch<{ required: number; passes: PassCandidate[] }>("/api/robux/passes", { recipientUserId: recipient.userId, net });
      setPasses(d.passes);
      setRequired(d.required);
      setState("done");
    } catch (e) {
      setErr((e as Error).message);
      setState("error");
    }
  }, [recipient.userId, net]);

  useEffect(() => {
    void search();
  }, [search]);

  const verify = async (pass: number | string, universeId?: number) => {
    setChecking(pass);
    setErr(null);
    setLastTarget({ pass, universeId });
    try {
      const v = await apiFetch<VerificationResult>("/api/robux/verify", { recipientUserId: recipient.userId, net, pass, universeId });
      setLast(v);
      setChecks((c) => c + 1);
      if (v.status === "valid") onVerified(v);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setChecking(null);
    }
  };

  const good = passes.find((p) => p.problems.length === 0);
  // Si no hay uno correcto, el más cercano al precio pedido (probablemente el que creó para esto).
  const closest = !good && required != null
    ? [...passes].filter((p) => p.priceInRobux != null).sort((a, b) => Math.abs(a.priceInRobux! - required) - Math.abs(b.priceInRobux! - required))[0]
    : undefined;
  const mock = last?.mode === "mock" || recipient.mode === "mock";

  return (
    <div className="gp2">
      {mock && <p className="notice notice--demo"><FlaskConical size={15} aria-hidden="true" /> Simulación de Roblox: los pases de este usuario son de prueba.</p>}

      {required != null && (
        <div className="gp2__req">
          <span>Tu pase debe costar exactamente</span>
          <strong><Robux amount={required} size={18} /></strong>
          <CopyBtn text={String(required)} />
        </div>
      )}

      {state === "searching" && <p className="gp__status"><Loader2 size={16} className="spin" aria-hidden="true" /> Buscando los pases de @{recipient.username}…</p>}
      {state === "error" && (
        <div className="notice notice--bad" role="alert">
          <p>{err}</p>
          <button type="button" className="btn btn--secondary btn--sm" onClick={search}><RefreshCw size={14} aria-hidden="true" /> Reintentar</button>
        </div>
      )}

      {/* Última verificación con problemas: siempre leída de Roblox por el servidor */}
      {last && last.status !== "valid" && (
        <div className="verify-bad" role="alert">
          <div className="verify-bad__head">
            <PassIcon src={last.pass.iconUrl} size={44} />
            <strong>{last.pass.name}</strong>
            <span className="muted">Verificado {checks > 1 ? `${checks} veces` : "1 vez"}</span>
          </div>
          {last.problems.includes("price_too_low") || last.problems.includes("price_too_high") ? (
            <dl className="price-cmp">
              <div><dt>Precio actual</dt><dd className="is-bad"><Robux amount={last.observed} size={18} /></dd></div>
              <div><dt>Precio requerido</dt><dd><Robux amount={last.required} size={18} /> <CopyBtn text={String(last.required)} /></dd></div>
            </dl>
          ) : null}
          <ul className="verify-bad__list">{last.problemText.map((t) => <li key={t}>{t}</li>)}</ul>
          <ol className="dash-steps">
            <li>Toca <strong>Cambiar precio en Roblox</strong>: se abre la página de ventas de este pase en el Creator Hub.</li>
            <li>Activa <strong>Item for Sale</strong> y escribe <strong>{formatRobux(last.required)}</strong>. Desactiva Regional Pricing.</li>
            <li>Guarda y vuelve aquí: <strong>Ya lo cambié, verificar</strong>.</li>
          </ol>
          <div className="btn-row">
            <a href={last.editUrl} target="_blank" rel="noopener noreferrer" className="btn btn--secondary"><ExternalLink size={15} aria-hidden="true" /> Cambiar precio en Roblox</a>
            <button type="button" className="btn btn--primary" disabled={checking !== null} onClick={() => lastTarget && verify(lastTarget.pass, lastTarget.universeId)}>
              {checking !== null ? <Loader2 size={16} className="spin" aria-hidden="true" /> : <RefreshCw size={16} aria-hidden="true" />} Ya lo cambié, verificar
            </button>
          </div>
          <p className="muted">Roblox puede tardar unos segundos en mostrar el precio nuevo. No avanzamos hasta leer el precio correcto.</p>
          {last.mode === "mock" && (
            <button type="button" className="link-btn" onClick={() => apiFetch("/api/robux/mock-price", { passId: last.pass.passId, price: last.required }).catch(() => {})}>
              Simulación: hacer como si cambiara el precio en Roblox
            </button>
          )}
        </div>
      )}

      {state === "done" && !last && !browse && (good || closest) && (() => {
        const p = (good ?? closest)!;
        return (
          <div className={`found ${good ? "" : "found--warn"}`}>
            <h3>{good ? "Encontramos tu pase" : "Encontramos un pase, pero el precio no coincide"}</h3>
            <div className="found__card">
              <PassIcon src={p.iconUrl} size={60} />
              <div>
                <strong>{p.name}</strong>
                <small className="muted">En {p.experienceName} · de @{recipient.username}</small>
              </div>
            </div>
            <div className="found__price">
              <span>Precio</span>
              <span className={good ? "is-ok" : "is-bad"}><Robux amount={p.priceInRobux} size={17} /> {good ? <><Check size={15} aria-hidden="true" /> Correcto</> : <>· debe ser {formatRobux(required ?? 0)}</>}</span>
            </div>
            {good ? (
              <>
                <p className="muted">No borres el pase ni le cambies el precio hasta recibir tus Robux.</p>
                <button type="button" className="btn btn--primary btn--block" disabled={checking !== null} onClick={() => verify(p.passId, p.universeId)}>
                  {checking === p.passId ? <Loader2 size={16} className="spin" aria-hidden="true" /> : null} Usar este pase <ArrowRight size={16} aria-hidden="true" />
                </button>
              </>
            ) : (
              <div className="btn-row">
                <a href={p.salesUrl} target="_blank" rel="noopener noreferrer" className="btn btn--secondary"><ExternalLink size={15} aria-hidden="true" /> Cambiar precio en Roblox</a>
                <button type="button" className="btn btn--primary" disabled={checking !== null} onClick={() => verify(p.passId, p.universeId)}>
                  {checking === p.passId ? <Loader2 size={16} className="spin" aria-hidden="true" /> : <RefreshCw size={16} aria-hidden="true" />} Ya lo cambié, verificar
                </button>
              </div>
            )}
            <button type="button" className="link-btn found__other" onClick={() => setBrowse(true)}>No es este, elegir otro o crear uno</button>
          </div>
        );
      })()}

      {state === "done" && !last && (browse || (!good && !closest)) && (
        passes.length ? (
          <div className="gp__list">
            <p className="muted">Pases públicos de @{recipient.username}. Elige el que creaste para este pedido:</p>
            <ul>
              {passes.slice(0, 12).map((p) => (
                <li key={p.passId} className={`gp__item ${p.problems.length ? "" : "is-good"}`}>
                  <PassIcon src={p.iconUrl} size={40} />
                  <div>
                    <strong>{p.name}</strong>
                    <small className="muted">{p.experienceName} · {p.priceInRobux != null ? <Robux amount={p.priceInRobux} size={12} /> : "sin precio"} {p.isForSale ? "" : "· no está a la venta"}</small>
                    {p.problems.length > 0 && <small className="is-warn">{p.problemText[0]}</small>}
                  </div>
                  <button type="button" className="btn btn--secondary btn--sm" disabled={checking !== null} onClick={() => verify(p.passId, p.universeId)}>
                    {checking === p.passId ? <Loader2 size={14} className="spin" aria-hidden="true" /> : null} Usar
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="gp__none">
            <strong>@{recipient.username} todavía no tiene un pase público</strong>
            <ol className="dash-steps">
              <li>Abre el Creator Hub → Creations → tu experiencia → Monetization → Passes → <strong>Create a Pass</strong>.</li>
              <li>En Sales activa <strong>Item for Sale</strong> con el precio de arriba y desactiva Regional Pricing.</li>
              <li>Vuelve y toca <strong>Ya lo creé, buscar de nuevo</strong>.</li>
            </ol>
            <div className="btn-row">
              <a href="https://create.roblox.com/dashboard/creations" target="_blank" rel="noopener noreferrer" className="btn btn--secondary"><ExternalLink size={15} aria-hidden="true" /> Abrir Creator Hub</a>
              <button type="button" className="btn btn--primary" onClick={search}><RefreshCw size={15} aria-hidden="true" /> Ya lo creé, buscar de nuevo</button>
            </div>
            <Link href="/ayuda/crear-pase" target="_blank" className="link">Guía con imágenes</Link>
          </div>
        )
      )}

      <details className="gp2__paste">
        <summary>¿Tienes el enlace o el número del pase?</summary>
        <form className="gp__paste" onSubmit={(e) => { e.preventDefault(); if (pasted.trim()) void verify(pasted.trim()); }}>
          <label className="field">
            <span>Enlace o número del pase</span>
            <input value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder="https://www.roblox.com/game-pass/…" />
          </label>
          <button className="btn btn--secondary" disabled={checking !== null || !pasted.trim()}>Verificar</button>
        </form>
      </details>
      {err && state !== "error" && <p className="field__error" role="alert">{err}</p>}
      <p className="notice notice--warn">
        <ShieldQuestion size={15} aria-hidden="true" /> Precio regional (Managed Pricing): Roblox no deja comprobarlo desde fuera. Desactívalo en tu pase; si al comprar vemos otro precio, no compramos y te avisamos sin cobrar otra vez.
      </p>
    </div>
  );
}

// ---------- Ventana de compra: Cuenta → Entrega → Pago ----------

function BuyDialog({ open, onClose, method, quote, onChangeMethod }: { open: boolean; onClose: () => void; method: Method; quote: RobuxQuote; onChangeMethod: () => void }) {
  const router = useRouter();
  const { user, sessionLoaded, currency, addRobux, toast, setCartOpen } = useStore();
  const [step, setStep] = useState<0 | 1 | 2>(0);
  const [recipient, setRecipient] = useState<Recipient | null>(null);
  const [verification, setVerification] = useState<VerificationResult | null>(null);
  const [saved, setSaved] = useState<Saved[]>([]);

  useEffect(() => {
    if (!open || !user) return;
    apiFetch<{ recipients: Saved[] }>("/api/me/recipients").then((d) => setSaved(d.recipients)).catch(() => setSaved([]));
  }, [open, user]);

  // Cambiar cantidad o método invalida el pase verificado (el servidor también lo exige).
  useEffect(() => {
    setVerification(null);
    if (step === 2) setStep(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quote.net, method]);

  const choose = (r: Recipient) => {
    setRecipient(r);
    setVerification(null);
    setStep(1);
  };

  const addLine = () => {
    if (!recipient) return;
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

  const steps = ["Cuenta", "Entrega", "Pago"];
  return (
    <Dialog open={open} onClose={onClose} label={`Comprar ${formatRobux(quote.net)} Robux`} className="buy">
      <div className="buy__head">
        {step > 0 && <button type="button" className="icon-btn icon-btn--sm" aria-label="Volver" onClick={() => setStep((s) => (s - 1) as 0 | 1)}><ArrowLeft size={16} /></button>}
        <span className="rbx-tile" aria-hidden="true"><RobuxIcon size={24} /></span>
        <div>
          <strong>{formatRobux(quote.net)} Robux</strong>
          <span className="muted">{method === "gamepass" ? "Gamepass" : "Grupo"} · <button type="button" className="link-btn" onClick={onChangeMethod}>Cambiar</button></span>
        </div>
      </div>
      <ol className="buy__steps" aria-label="Pasos">
        {steps.map((s, i) => <li key={s} className={i <= step ? "is-on" : ""} aria-current={i === step ? "step" : undefined}><span />{s}</li>)}
      </ol>

      <div className="buy__body">
        {step === 0 && (
          !user ? (
            sessionLoaded && (
              <>
                <h3>Entra para continuar</h3>
                <p className="muted">Guardamos tu pedido en tu cuenta. Lo que elegiste se conserva.</p>
                <LoginForm compact onDone={() => {}} />
              </>
            )
          ) : (
            <>
              <h3>¿Para qué cuenta?</h3>
              <p className="muted buy__lock"><Lock size={14} aria-hidden="true" /> Solo usamos tu usuario para enviarte los Robux. Nunca te pedimos la contraseña.</p>
              <RobloxUserLookup label="Usuario de Roblox" onConfirm={choose} compact />
              {saved.length > 0 && (
                <div className="saved">
                  <h4>Tus cuentas</h4>
                  <ul>
                    {saved.map((s) => (
                      <li key={s.userId}>
                        <button type="button" onClick={() => choose({ ...s, mode: "live" })}>
                          <RobloxAvatar r={s} size={40} />
                          <span><strong>{s.displayName}</strong><small className="muted">@{s.username} · usada {relativeTime(s.lastUsed)}</small></span>
                          <ChevronRight size={16} aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )
        )}

        {step === 1 && recipient && (
          method === "gamepass" ? (
            <GamepassStep net={quote.net} recipient={recipient} onVerified={(v) => { setVerification(v); setStep(2); }} />
          ) : (
            <div className="group-step">
              <Image src="/img/method-group.webp" alt="" width={420} height={210} className="group-step__art" />
              <h3>Únete al grupo de Dussets</h3>
              <ol className="dash-steps">
                <li>Con la cuenta <strong>@{recipient.username}</strong>, únete al grupo de Dussets en Roblox (el enlace queda en tu pedido).</li>
                <li>Roblox exige un tiempo dentro del grupo antes de recibir pagos: la entrega estimada es de 14 a 15 días.</li>
                <li>No salgas del grupo hasta recibir tus Robux.</li>
              </ol>
              <button type="button" className="btn btn--primary btn--block" onClick={() => setStep(2)}>Entendido, continuar <ArrowRight size={16} aria-hidden="true" /></button>
            </div>
          )
        )}

        {step === 2 && recipient && (
          <div className="ready">
            <h3><CheckCircle2 size={20} aria-hidden="true" /> Todo listo para pagar</h3>
            <p className="muted">Empezamos tu entrega en cuanto se confirme el pago y te avisamos al entregarla.</p>
            <div className="ready__amount"><RobuxIcon size={34} /> <strong>{formatRobux(quote.net)}</strong></div>
            <p className="muted ready__for">Robux para @{recipient.username}</p>
            <dl className="ready__rows">
              <div>
                <dt><RobloxAvatar r={recipient} size={36} /> <span><small className="muted">Cuenta</small>@{recipient.username}</span></dt>
                <dd><button type="button" className="link-btn" onClick={() => setStep(0)}>Cambiar</button></dd>
              </div>
              <div>
                <dt><span className="ready__ico" aria-hidden="true">{method === "gamepass" ? <Ticket size={16} /> : <Users size={16} />}</span> <span><small className="muted">Entrega</small>{method === "gamepass" ? <>Gamepass · <Robux amount={verification?.required ?? quote.gross} size={13} /></> : "Grupo · 14 a 15 días"}</span></dt>
                <dd><CheckCircle2 size={18} className="is-ok" aria-label="Listo" /></dd>
              </div>
            </dl>
          </div>
        )}
      </div>

      <footer className="buy__foot">
        <div className="buy__total"><span>Total a pagar</span><strong><Money minor={quote.totalMinor} currency={currency} /></strong></div>
        {step === 2 && recipient ? (
          <>
            <button type="button" className="btn btn--primary btn--block" onClick={() => { addLine(); router.push("/checkout"); }}>Ir al pago <ArrowRight size={17} aria-hidden="true" /></button>
            <button type="button" className="btn btn--secondary btn--block" onClick={() => { addLine(); onClose(); toast("Robux en tu carrito", { label: "Ver carrito", onClick: () => setCartOpen(true) }); }}>
              <ShoppingCart size={16} aria-hidden="true" /> Añadir al carrito y seguir comprando
            </button>
          </>
        ) : (
          <p className="muted buy__hint">{step === 0 ? "Escribe el usuario o elige una de tus cuentas." : method === "gamepass" ? "Verificamos tu pase en Roblox antes de que pagues." : ""}</p>
        )}
      </footer>
    </Dialog>
  );
}

// ---------- Página ----------

export function RobuxFlow() {
  const { currency, country, setCountry, catalog } = useStore();
  const params = useSearchParams();
  const [method, setMethod] = useState<Method>(params.get("method") === "group" ? "group" : "gamepass");
  const q = useQuote(method, currency, Number(params.get("net")) || 1_700);
  const [store, setStore] = useState<Storefront | null>(null);
  const [open, setOpen] = useState(false);
  const [countryQ, setCountryQ] = useState("");

  useEffect(() => {
    fetch(`/api/robux/store?currency=${currency}`).then((r) => r.json()).then(setStore).catch(() => setStore(null));
  }, [currency]);

  const quote = q.quote;
  const packs = store?.packs?.[method] ?? [];
  const cashback = quote && store ? Math.floor((quote.totalMinor * store.cashbackBps) / 10_000) : 0;
  const countries = useMemo(() => catalog.countries.filter((c) => !countryQ.trim() || c.name.toLowerCase().includes(countryQ.trim().toLowerCase())), [catalog.countries, countryQ]);
  const methods = catalog.paymentMethods.filter((p) => p.countries.includes(country));

  if (!catalog.robuxLimits[currency]) {
    return <div className="wrap"><div className="notice">Aún no hay precios de Robux en {currency}. Cambia la moneda a COP en el selector de arriba.</div></div>;
  }

  return (
    <div className="rbxp">
      <header className="rbxp__hero card">
        <span className="rbx-tile rbx-tile--lg" aria-hidden="true"><RobuxIcon size={44} /></span>
        <div>
          <h1>Robux</h1>
          <p className="muted">Por Grupo o Gamepass, pagando en tu moneda. Verificamos tu pase antes de cobrar.</p>
          <ul className="rbxp__chips">
            <li><BadgeCheck size={14} aria-hidden="true" /> Pase verificado antes de pagar</li>
            <li><Wallet size={14} aria-hidden="true" /> Pago en tu moneda local</li>
            <li><Headphones size={14} aria-hidden="true" /> Soporte por personas</li>
          </ul>
        </div>
        <RobuxIcon size={260} className="rbxp__deco" />
      </header>

      <div className="rbxp__proof">
        <div className="rbxp__avatars" aria-hidden="true">
          {(store?.recent ?? []).slice(0, 4).map((r, i) => <RobloxAvatar key={i} r={{ username: r.name, avatarUrl: r.avatar }} size={36} />)}
          {!store?.recent.length && <span className="rbx-tile" aria-hidden="true"><RobuxIcon size={18} /></span>}
        </div>
        <div>
          <strong>{store?.deliveredCount ? `${store.deliveredCount.toLocaleString("es-CO")} ${store.deliveredCount === 1 ? "pedido entregado" : "pedidos entregados"}` : "Cada pedido se sigue en tiempo real"}</strong>
          <span className="muted">{store?.deliveredCount ? "Algunos de los últimos clientes que recibieron sus Robux." : "Pago, pase y entrega con su estado real en tu cuenta."}</span>
        </div>
        {store?.reviews.count ? (
          <Link href="/resenas" className="rbxp__rating">
            <span className="stars" aria-hidden="true">{"★★★★★"}</span> <strong>{store.reviews.avg?.toLocaleString("es-CO")} de 5</strong> <span className="muted">{store.reviews.count.toLocaleString("es-CO")} reseñas</span> <ChevronRight size={14} aria-hidden="true" />
          </Link>
        ) : (
          <Link href="/resenas" className="rbxp__rating">Escribe la primera reseña <ChevronRight size={14} aria-hidden="true" /></Link>
        )}
      </div>

      <div className="rbxp__grid">
        <div className="rbxp__main">
          <section className="card rbxp__sec">
            <h2>Elige tus Robux</h2>
            <p className="muted">Elige un paquete o escribe una cantidad personalizada.</p>
            {packs.length > 0 && <PackGrid packs={packs} selected={q.last === "robux" && quote ? quote.net : null} onPick={(n) => q.setRobux(String(n))} popular={store?.popular ?? null} currency="COP" />}
            <div className="or"><span>O escribe tu propia cantidad</span></div>
            <div className="custom">
              <h3><RobuxIcon size={18} /> Cantidad personalizada</h3>
              <div className="custom__fields">
                <label className="field">
                  <span>Cantidad de Robux</span>
                  <input inputMode="numeric" value={q.robux} onChange={(e) => q.setRobux(e.target.value)} />
                </label>
                <span className="calc__eq" aria-hidden="true">⇄</span>
                <label className="field">
                  <span>Precio en {currency}</span>
                  <input inputMode="numeric" value={q.budget} onChange={(e) => q.setBudget(e.target.value)} />
                </label>
              </div>
              {q.err ? <p className="field__error" role="alert">{q.err}</p> : <p className="muted custom__help">{store?.limits ? `Entre ${formatRobux(store.limits.min)} y ${formatRobux(store.limits.max)} Robux.` : ""} {q.last === "budget" ? "Con presupuesto, calculamos la mayor cantidad que no supera lo que escribiste." : ""}</p>}
            </div>
          </section>

          <section className="card rbxp__sec">
            <h2>Método de entrega</h2>
            <p className="muted">¿Cómo quieres recibir tus Robux?</p>
            <div className="dmethods" role="radiogroup" aria-label="Método de entrega">
              {(["group", "gamepass"] as const).map((m) => (
                <button key={m} type="button" role="radio" aria-checked={method === m} className={`dmethod ${method === m ? "is-on" : ""}`} onClick={() => setMethod(m)}>
                  {m === "group" && <span className="rpack__badge">Precio más bajo</span>}
                  <span className="dmethod__ico" aria-hidden="true">{m === "group" ? <Users size={20} /> : <Ticket size={20} />}</span>
                  <span className="dmethod__txt">
                    <strong>{m === "group" ? "Grupo" : "Gamepass"}</strong>
                    <small className="muted">{m === "group" ? "A través de nuestro grupo" : "Entrega directa en tu cuenta"}</small>
                  </span>
                  {method === m && <span className="rpack__check" aria-hidden="true"><Check size={13} /></span>}
                  <small className="dmethod__foot">
                    {m === "group" ? "Debes unirte a un grupo · 14 a 15 días" : `Requiere crear un gamepass · Mín ${formatRobux(store?.limits?.min ?? 200)}`}
                    {store?.perThousand && <> · <Money minor={store.perThousand[m]} currency="COP" /> por 1.000</>}
                  </small>
                </button>
              ))}
            </div>
          </section>

          <section className="card rbxp__sec">
            <div className="rbxp__pmhead">
              <span className="rbx-tile rbx-tile--sm" aria-hidden="true"><Lock size={16} /></span>
              <div><h2>Métodos de pago</h2><p className="muted">Elige tu país y mira lo que aceptamos.</p></div>
              <span className="tag">{methods.length} {methods.length === 1 ? "método" : "métodos"}</span>
            </div>
            <div className="countrybar">
              <label className="field-search field-search--sm">
                <Search size={16} aria-hidden="true" />
                <input type="search" value={countryQ} onChange={(e) => setCountryQ(e.target.value)} placeholder="Busca tu país" aria-label="Buscar país" />
              </label>
              <div className="chips">
                {countries.map((c) => (
                  <button key={c.code} type="button" className={`chip ${country === c.code ? "is-on" : ""}`} onClick={() => setCountry(c.code)}>
                    <Flag code={c.code} size={16} /> {c.name}
                  </button>
                ))}
              </div>
            </div>
            <ul className="pmlist">
              {methods.map((m) => (
                <li key={m.id}>
                  <span className="pmlist__ico" aria-hidden="true">{m.name.slice(0, 1)}</span>
                  <span><strong>{m.name}</strong><small className="muted">{m.currencies.join(", ")}{m.live ? "" : " · simulado en la demo"}</small></span>
                </li>
              ))}
              {!methods.length && <li className="muted">Todavía no hay métodos para este país.</li>}
            </ul>
          </section>
        </div>

        <aside className="rbxp__side">
          <div className="card buybox2">
            <div className="buybox2__head">
              <span className="rbx-tile" aria-hidden="true"><RobuxIcon size={24} /></span>
              <div><small className="muted">Tu compra</small><strong>{quote ? formatRobux(quote.net) : "—"} <span>Robux</span></strong></div>
            </div>
            <dl className="buybox2__rows">
              <div><dt>{method === "gamepass" ? <Ticket size={15} aria-hidden="true" /> : <Users size={15} aria-hidden="true" />} Por {method === "gamepass" ? "Gamepass" : "Grupo"}</dt><dd>{store?.perThousand ? <><Money minor={store.perThousand[method]} currency="COP" /> por 1.000</> : null}</dd></div>
              {quote?.gross != null && <div><dt>Precio de tu pase</dt><dd><Robux amount={quote.gross} size={13} /></dd></div>}
            </dl>
            <dl className="buybox2__sum">
              <div><dt>{quote ? `${formatRobux(quote.net)} Robux` : "Robux"}</dt><dd>{quote ? <Money minor={quote.subtotalMinor} currency={currency} /> : "—"}</dd></div>
              {quote && quote.discountMinor > 0 && <div><dt>Descuento por volumen</dt><dd>−<Money minor={quote.discountMinor} currency={currency} /></dd></div>}
              {cashback > 0 && <div className="is-ok"><dt><Wallet size={14} aria-hidden="true" /> Cashback {(store!.cashbackBps / 100).toLocaleString("es-CO")} % en tu saldo</dt><dd>+<Money minor={cashback} currency={currency} /></dd></div>}
            </dl>
            <div className="buybox2__total"><span>Total</span><strong>{q.loading ? <Loader2 size={18} className="spin" aria-label="Calculando" /> : quote ? <Money minor={quote.totalMinor} currency={currency} /> : "—"}</strong></div>
            <button type="button" className="btn btn--primary btn--block" disabled={!quote || !!q.err} onClick={() => setOpen(true)}>
              Comprar {quote ? `${formatRobux(quote.net)} Robux` : ""} <ArrowRight size={17} className="arrow" aria-hidden="true" />
            </button>
            <p className="muted buybox2__note"><AlertTriangle size={13} aria-hidden="true" /> Si tu medio de pago cobra comisión, la ves antes de pagar.</p>
          </div>

          <div className="card recent2">
            <div className="recent2__head"><h3>Compras recientes</h3>{store?.recent.length ? <span className="live"><span /> En vivo</span> : null}</div>
            {store?.recent.length ? (
              <ul>
                {store.recent.map((r, i) => (
                  <li key={i}>
                    <RobloxAvatar r={{ username: r.name, avatarUrl: r.avatar }} size={38} />
                    <span><strong>{r.name}</strong><small className="muted">{relativeTime(r.at)}{r.demo ? " · demo" : ""}</small></span>
                    <span className="recent2__amt">+<Robux amount={r.net} size={13} /></span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">Aquí aparecerán las entregas completadas, con el usuario abreviado. No mostramos compras inventadas.</p>
            )}
          </div>
        </aside>
      </div>

      {quote && <BuyDialog open={open} onClose={() => setOpen(false)} method={method} quote={quote} onChangeMethod={() => { setOpen(false); document.querySelector(".dmethods")?.scrollIntoView({ behavior: "smooth", block: "center" }); }} />}
    </div>
  );
}
