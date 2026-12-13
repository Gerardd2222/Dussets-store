"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, ArrowRight, Check, CheckCircle2, Copy, ExternalLink, Loader2, RefreshCw, Search, ShieldQuestion, Users, Ticket, Pencil, Info, FlaskConical } from "lucide-react";
import { apiFetch, useStore } from "@/features/store/StoreProvider";
import { LoginForm } from "@/components/account/LoginForm";
import { Money } from "@/components/ui/Money";
import { formatRobux } from "@/server/domain/money";
import type { RobuxQuote } from "@/server/domain/robux";
import type { PassCandidate, VerificationResult } from "@/server/robux";

type Recipient = { userId: number; username: string; displayName: string; avatarUrl: string | null; mode: "live" | "mock" };
type Method = "group" | "gamepass";
const PACKS = [200, 400, 500, 1000, 2000, 4000, 10000];

const fmtInt = (s: string) => s.replace(/\D/g, "").slice(0, 12);

// ---------- Paso 0: calculadora ----------

function Calculator({ method, setMethod, quote, setQuote, limits }: { method: Method; setMethod: (m: Method) => void; quote: RobuxQuote | null; setQuote: (q: RobuxQuote | null) => void; limits: { min: number; max: number } | null }) {
  const { currency } = useStore();
  const params = useSearchParams();
  const [robux, setRobux] = useState(params.get("net") ?? "1000");
  const [budget, setBudget] = useState("");
  // Se recuerda cuál escribió el cliente: el otro campo se calcula y no provoca un bucle.
  const [last, setLast] = useState<"robux" | "budget">("robux");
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
    }, 220);
    return () => {
      ctl.abort();
      window.clearTimeout(t);
    };
  }, [robux, budget, last, method, currency, setQuote]);

  return (
    <div className="calc card">
      <div className="segmented-2" role="radiogroup" aria-label="Método de entrega">
        {(["gamepass", "group"] as const).map((m) => (
          <button key={m} type="button" role="radio" aria-checked={method === m} onClick={() => setMethod(m)}>
            {m === "gamepass" ? <Ticket size={16} aria-hidden="true" /> : <Users size={16} aria-hidden="true" />}
            <span>
              <strong>{m === "gamepass" ? "Gamepass" : "Grupo"}</strong>
              <small>{m === "gamepass" ? "Sin unirte a un grupo" : "Precio más bajo · 14-15 días"}</small>
            </span>
          </button>
        ))}
      </div>
      <div className="calc__fields">
        <label className="field">
          <span>Robux que recibes</span>
          <input inputMode="numeric" value={robux} onChange={(e) => { setRobux(fmtInt(e.target.value)); setLast("robux"); }} aria-describedby="calc-help" />
        </label>
        <span className="calc__eq" aria-hidden="true">⇄</span>
        <label className="field">
          <span>Tu presupuesto ({currency})</span>
          <input inputMode="numeric" value={budget} onChange={(e) => { setBudget(fmtInt(e.target.value)); setLast("budget"); }} />
        </label>
      </div>
      <div className="calc__packs" aria-label="Cantidades rápidas">
        {PACKS.map((p) => (
          <button key={p} type="button" className={`chip ${quote?.net === p && last === "robux" ? "is-on" : ""}`} onClick={() => { setRobux(String(p)); setLast("robux"); }}>
            {formatRobux(p)}
          </button>
        ))}
      </div>
      <p id="calc-help" className="muted calc__help">
        {limits ? `Entre ${formatRobux(limits.min)} y ${formatRobux(limits.max)} Robux.` : ""} {last === "budget" ? "Con presupuesto, calculamos la mayor cantidad cuyo total no supera lo que escribiste." : ""}
      </p>
      {err && <p className="field__error" role="alert">{err}</p>}
      {quote && (
        <dl className="calc__out" aria-live="polite">
          <div><dt>Recibes</dt><dd><strong>{formatRobux(quote.net)} R$</strong></dd></div>
          {quote.gross != null && <div><dt>Precio que tendrá tu pase</dt><dd>{formatRobux(quote.gross)} R$ <small className="muted">(Roblox se queda el 30 %)</small></dd></div>}
          {quote.discountMinor > 0 && <div><dt>Descuento</dt><dd>−<Money minor={quote.discountMinor} currency={currency} /></dd></div>}
          <div className="calc__total"><dt>Pagas a Dussets</dt><dd>{loading ? <Loader2 size={16} className="spin" aria-label="Calculando" /> : <Money minor={quote.totalMinor} currency={currency} />}</dd></div>
        </dl>
      )}
    </div>
  );
}

// ---------- Paso 2: cuenta destinataria ----------

function RecipientStep({ recipient, setRecipient }: { recipient: Recipient | null; setRecipient: (r: Recipient | null) => void }) {
  const [name, setName] = useState(recipient?.username ?? "");
  const [found, setFound] = useState<Recipient | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (recipient) {
    return (
      <div className="rcp rcp--chosen">
        <Avatar r={recipient} />
        <div>
          <strong>{recipient.displayName}</strong>
          <span className="muted">@{recipient.username} · id {recipient.userId}</span>
        </div>
        <button type="button" className="btn btn--secondary btn--sm" onClick={() => { setRecipient(null); setFound(null); }}>
          <Pencil size={14} aria-hidden="true" /> Cambiar
        </button>
      </div>
    );
  }

  return (
    <div className="rcp">
      <form
        className="rcp__search"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setErr(null);
          setFound(null);
          try {
            const d = await apiFetch<{ recipient: Recipient }>("/api/robux/recipient", { username: name.trim() });
            setFound(d.recipient);
          } catch (e2) {
            setErr((e2 as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <label className="field">
          <span>Usuario de Roblox que recibe los Robux</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="usuario (sin @)" autoComplete="off" required minLength={3} maxLength={20} />
        </label>
        <button className="btn btn--secondary" disabled={busy}>{busy ? <Loader2 size={16} className="spin" aria-hidden="true" /> : <Search size={16} aria-hidden="true" />} Buscar</button>
      </form>
      <p className="muted rcp__note">Es la cuenta de Roblox que recibe los Robux, no tu cuenta de Dussets. Nunca pidas ni des la contraseña.</p>
      {err && <p className="field__error" role="alert">{err}</p>}
      {found && (
        <div className="rcp__found">
          <Avatar r={found} />
          <div>
            <strong>{found.displayName}</strong>
            <span className="muted">@{found.username}</span>
            {found.mode === "mock" && <span className="tag tag--demo">Simulación</span>}
          </div>
          <button type="button" className="btn btn--primary btn--sm" onClick={() => setRecipient(found)}>
            <Check size={15} aria-hidden="true" /> Es esta cuenta
          </button>
        </div>
      )}
    </div>
  );
}

function Avatar({ r }: { r: Recipient | { username: string; avatarUrl: string | null } }) {
  return r.avatarUrl ? (
    // Imagen servida por Roblox (rbxcdn); no pasa por el optimizador.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={r.avatarUrl} alt="" width={56} height={56} className="avatar-img" referrerPolicy="no-referrer" />
  ) : (
    <span className="avatar-img avatar-img--ph" aria-hidden="true">{r.username.slice(0, 2).toUpperCase()}</span>
  );
}

// ---------- Paso 3: entrega por Gamepass ----------

function CopyBtn({ text }: { text: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button type="button" className="mini-btn" onClick={() => navigator.clipboard?.writeText(text).then(() => { setOk(true); setTimeout(() => setOk(false), 1500); }).catch(() => {})}>
      {ok ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />} {ok ? "Copiado" : "Copiar"}
    </button>
  );
}

function DashboardSteps({ passName, experience }: { passName?: string; experience?: string | null }) {
  return (
    <ol className="dash-steps">
      <li>Abre el Creator Hub (se abre en otra pestaña; tu progreso aquí se conserva).</li>
      <li>Creations → {experience ? <strong>{experience}</strong> : "tu experiencia"}.</li>
      <li>Monetization → Passes → {passName ? <strong>{passName}</strong> : "tu pase"} → Sales.</li>
      <li>Activa la venta y escribe el precio exacto. Desactiva Managed Pricing (precio regional).</li>
    </ol>
  );
}

function GamepassStep({ net, recipient, verification, setVerification }: { net: number; recipient: Recipient; verification: VerificationResult | null; setVerification: (v: VerificationResult | null) => void }) {
  const [state, setState] = useState<"idle" | "searching" | "done" | "error">("idle");
  const [passes, setPasses] = useState<PassCandidate[]>([]);
  const [required, setRequired] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pasted, setPasted] = useState("");
  const [checking, setChecking] = useState<number | string | null>(null);
  const [last, setLast] = useState<VerificationResult | null>(null);
  const [lastTarget, setLastTarget] = useState<{ pass: number | string; universeId?: number } | null>(null);
  const [checks, setChecks] = useState(0);

  const search = async () => {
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
  };

  useEffect(() => {
    void search();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recipient.userId, net]);

  const verify = async (pass: number | string, universeId?: number) => {
    setChecking(pass);
    setErr(null);
    setLastTarget({ pass, universeId });
    try {
      const v = await apiFetch<VerificationResult>("/api/robux/verify", { recipientUserId: recipient.userId, net, pass, universeId });
      setLast(v);
      setChecks((c) => c + 1);
      if (v.status !== "valid") setVerification(null);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setChecking(null);
    }
  };

  if (verification) {
    return (
      <div className="pass-ok">
        <div className="pass-ok__head">
          <CheckCircle2 size={22} aria-hidden="true" />
          <strong>Pase verificado</strong>
          <span className="muted">Vence {new Date(verification.expiresAt).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" })}</span>
        </div>
        <PassSummary v={verification} />
        <button type="button" className="link-btn" onClick={() => { setVerification(null); setLast(null); }}>Usar otro pase</button>
      </div>
    );
  }

  const mock = last?.mode === "mock" || recipient.mode === "mock";

  return (
    <div className="gp">
      {mock && (
        <p className="notice notice--demo"><FlaskConical size={15} aria-hidden="true" /> Simulación de Roblox: los pases de este usuario son de prueba.</p>
      )}
      {required != null && (
        <div className="gp__req">
          <span>Tu pase debe costar exactamente</span>
          <strong>{formatRobux(required)} R$</strong>
          <CopyBtn text={String(required)} />
        </div>
      )}

      {state === "searching" && <p className="gp__status"><Loader2 size={16} className="spin" aria-hidden="true" /> Buscando pases públicos de @{recipient.username}…</p>}
      {state === "error" && (
        <div className="notice notice--bad" role="alert">
          <p>{err}</p>
          <button type="button" className="btn btn--secondary btn--sm" onClick={search}><RefreshCw size={14} aria-hidden="true" /> Reintentar</button>
        </div>
      )}

      {/* Resultado de la última verificación (siempre leída de Roblox por el servidor) */}
      {last && last.status !== "valid" && (
        <div className="verify-bad" role="alert">
          <div className="verify-bad__head">
            <AlertTriangle size={18} aria-hidden="true" />
            <strong>{last.pass.name}</strong>
            <span className="muted">Verificado {checks > 1 ? `${checks} veces` : "1 vez"}</span>
          </div>
          {last.problems.includes("price_too_low") || last.problems.includes("price_too_high") ? (
            <dl className="price-cmp">
              <div><dt>Precio actual</dt><dd className="is-bad">{last.observed != null ? `${formatRobux(last.observed)} R$` : "—"}</dd></div>
              <div><dt>Precio requerido</dt><dd>{formatRobux(last.required)} R$ <CopyBtn text={String(last.required)} /></dd></div>
            </dl>
          ) : null}
          <ul className="verify-bad__list">{last.problemText.map((t) => <li key={t}>{t}</li>)}</ul>
          <p className="muted">Si ya lo cambiaste y sigue igual, Roblox puede tardar unos segundos en reflejarlo. No avanzamos hasta leer el precio correcto.</p>
          <DashboardSteps passName={last.pass.name} experience={last.pass.experienceName} />
          <div className="btn-row">
            <a href={last.editUrl} target="_blank" rel="noopener noreferrer" className="btn btn--secondary"><ExternalLink size={15} aria-hidden="true" /> Editar en Creator Hub</a>
            <button type="button" className="btn btn--primary" disabled={checking !== null} onClick={() => lastTarget && verify(lastTarget.pass, lastTarget.universeId)}>
              {checking !== null ? <Loader2 size={16} className="spin" aria-hidden="true" /> : <RefreshCw size={16} aria-hidden="true" />} Ya lo cambié, verificar
            </button>
          </div>
          {last.mode === "mock" && (
            <button type="button" className="link-btn" onClick={() => apiFetch("/api/robux/mock-price", { passId: last.pass.passId, price: last.required }).catch(() => {})}>
              Simulación: hacer como si cambiara el precio en Roblox
            </button>
          )}
        </div>
      )}
      {last?.status === "valid" && (
        <div className="pass-ok">
          <div className="pass-ok__head"><CheckCircle2 size={22} aria-hidden="true" /><strong>El pase cumple</strong></div>
          <PassSummary v={last} />
          <button type="button" className="btn btn--primary btn--block" onClick={() => setVerification(last)}>
            <Check size={16} aria-hidden="true" /> Usar este pase
          </button>
        </div>
      )}

      {state === "done" && !last && (
        passes.length ? (
          <div className="gp__list">
            <p className="muted">Encontramos {passes.length} {passes.length === 1 ? "pase" : "pases"}. Elige el que creaste para este pedido:</p>
            <ul>
              {passes.slice(0, 12).map((p) => (
                <li key={p.passId} className={`gp__item ${p.problems.length ? "" : "is-good"}`}>
                  <div>
                    <strong>{p.name}</strong>
                    <small className="muted">{p.experienceName} · {p.priceInRobux != null ? `${formatRobux(p.priceInRobux)} R$` : "sin precio"} {p.isForSale ? "" : "· no está a la venta"}</small>
                    {p.problems.length > 0 && <small className="is-warn">{p.problemText[0]}</small>}
                  </div>
                  <button type="button" className="btn btn--secondary btn--sm" disabled={checking !== null} onClick={() => verify(p.passId, p.universeId)}>
                    {checking === p.passId ? <Loader2 size={14} className="spin" aria-hidden="true" /> : null} Verificar
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="gp__none">
            <strong>No encontramos un pase en las experiencias públicas de @{recipient.username}</strong>
            <p className="muted">Crea uno con el precio exacto y vuelve a buscar. <Link href="/ayuda/crear-pase" target="_blank" className="link">Guía paso a paso</Link></p>
            <DashboardSteps />
            <div className="btn-row">
              <a href="https://create.roblox.com/dashboard/creations" target="_blank" rel="noopener noreferrer" className="btn btn--secondary"><ExternalLink size={15} aria-hidden="true" /> Abrir Creator Hub</a>
              <button type="button" className="btn btn--primary" onClick={search}><RefreshCw size={15} aria-hidden="true" /> Ya lo creé, buscar de nuevo</button>
            </div>
          </div>
        )
      )}

      <form className="gp__paste" onSubmit={(e) => { e.preventDefault(); if (pasted.trim()) void verify(pasted.trim()); }}>
        <label className="field">
          <span>¿Ya tienes el enlace o número del pase?</span>
          <input value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder="https://www.roblox.com/game-pass/…" />
        </label>
        <button className="btn btn--secondary" disabled={checking !== null || !pasted.trim()}>Verificar</button>
      </form>
      {err && state !== "error" && <p className="field__error" role="alert">{err}</p>}
    </div>
  );
}

function PassSummary({ v }: { v: VerificationResult }) {
  return (
    <>
      <div className="pass-card">
        {v.pass.iconUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={v.pass.iconUrl} alt="" width={64} height={64} referrerPolicy="no-referrer" />
        ) : (
          <span className="pass-card__ph" aria-hidden="true"><Ticket size={22} /></span>
        )}
        <dl>
          <div><dt>Pase</dt><dd>{v.pass.name} <small className="muted">#{v.pass.passId}</small></dd></div>
          <div><dt>Experiencia</dt><dd>{v.pass.experienceName ?? "No encontrada entre sus experiencias públicas"}</dd></div>
          <div><dt>Propietario</dt><dd>@{v.recipient.username}</dd></div>
          <div><dt>Precio</dt><dd className="is-ok">{v.observed != null ? formatRobux(v.observed) : "—"} R$ <Check size={14} aria-hidden="true" /></dd></div>
        </dl>
      </div>
      <p className="notice notice--warn">
        <ShieldQuestion size={15} aria-hidden="true" /> Precio regional (Managed Pricing): <strong>no pudimos verificarlo</strong> con las consultas de Roblox. Desactívalo en tu pase. Lo comprobamos al comprar: si vemos otro precio, no compramos y te avisamos sin cobrar otra vez.{" "}
        <Link href="/ayuda/precio-regional" target="_blank" className="link">Cómo desactivarlo</Link>
      </p>
    </>
  );
}

// ---------- Flujo completo ----------

export function RobuxFlow() {
  const router = useRouter();
  const { user, sessionLoaded, currency, catalog, addRobux, toast, setCartOpen } = useStore();
  const params = useSearchParams();
  const [method, setMethod] = useState<Method>(params.get("method") === "group" ? "group" : "gamepass");
  const [quote, setQuote] = useState<RobuxQuote | null>(null);
  const [started, setStarted] = useState(false);
  const [recipient, setRecipient] = useState<Recipient | null>(null);
  const [verification, setVerification] = useState<VerificationResult | null>(null);
  const flowRef = useRef<HTMLDivElement>(null);
  const limits = catalog.robuxLimits[currency] ?? null;

  // Cambiar cantidad, método o destinatario invalida la verificación anterior (el servidor también lo exige).
  const net = quote?.net ?? 0;
  const key = `${net}:${method}:${recipient?.userId ?? ""}`;
  const prevKey = useRef(key);
  useEffect(() => {
    if (prevKey.current !== key) {
      setVerification(null);
      prevKey.current = key;
    }
  }, [key]);

  const ready = !!quote && !!recipient && (method === "group" || !!verification);
  const step = !started ? 0 : !user ? 1 : !recipient ? 2 : method === "gamepass" && !verification ? 3 : 4;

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

  const steps = useMemo(() => ["Cantidad", "Cuenta", "Destinatario", "Entrega", "Resumen"], []);

  if (!limits) {
    return <div className="notice">Aún no hay precios de Robux en {currency}. Cambia la moneda a COP en el selector de arriba.</div>;
  }

  return (
    <div className="robux">
      <ol className="stepper-bar" aria-label="Pasos">
        {steps.map((s, i) => (
          <li key={s} className={i < step ? "is-done" : i === step ? "is-current" : ""} aria-current={i === step ? "step" : undefined}>
            <span>{i < step ? <Check size={13} aria-hidden="true" /> : i + 1}</span> {s}
          </li>
        ))}
      </ol>

      <div className="robux__grid">
        <div>
          <Calculator method={method} setMethod={setMethod} quote={quote} setQuote={setQuote} limits={limits} />
          {!started && (
            <button type="button" className="btn btn--primary btn--block robux__go" disabled={!quote} onClick={() => { setStarted(true); setTimeout(() => flowRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50); }}>
              Comprar {quote ? `${formatRobux(quote.net)} Robux` : ""} <ArrowRight size={17} className="arrow" aria-hidden="true" />
            </button>
          )}
        </div>

        <div ref={flowRef} className="robux__flow">
          {!started ? (
            <div className="card robux__explain">
              <h2>{method === "gamepass" ? "Cómo funciona por Gamepass" : "Cómo funciona por Grupo"}</h2>
              {method === "gamepass" ? (
                <ol className="mini-steps">
                  <li>Creas un pase en una experiencia tuya con el precio exacto que te indicamos.</li>
                  <li>Lo verificamos en Roblox <strong>antes</strong> de que pagues.</li>
                  <li>Pagas a Dussets y compramos tu pase. Roblox te deja el 70 % (los Robux que elegiste).</li>
                </ol>
              ) : (
                <ol className="mini-steps">
                  <li>Te unes al grupo de Dussets en Roblox.</li>
                  <li>Pagas. Roblox exige un tiempo dentro del grupo antes de recibir pagos.</li>
                  <li>Te enviamos los Robux desde el grupo (estimado 14 a 15 días).</li>
                </ol>
              )}
              <p className="muted">Nunca pedimos tu contraseña de Roblox.</p>
            </div>
          ) : (
            <div className="card robux__steps">
              {step === 1 && sessionLoaded && (
                <section>
                  <h2>Entra a tu cuenta de Dussets</h2>
                  <p className="muted">Para guardar tu pedido y verificar el pase. Lo que elegiste se conserva.</p>
                  <LoginForm compact onDone={() => {}} />
                </section>
              )}
              {step >= 2 && (
                <section>
                  <h2>¿Quién recibe los Robux?</h2>
                  <RecipientStep recipient={recipient} setRecipient={(r) => { setRecipient(r); setVerification(null); }} />
                </section>
              )}
              {step >= 3 && recipient && quote && method === "gamepass" && (
                <section>
                  <h2>Tu pase</h2>
                  <GamepassStep net={quote.net} recipient={recipient} verification={verification} setVerification={setVerification} />
                </section>
              )}
              {step === 4 && recipient && quote && method === "group" && (
                <section>
                  <h2>Entrega por Grupo</h2>
                  <p className="notice"><Info size={15} aria-hidden="true" /> Únete al grupo de Dussets en Roblox con @{recipient.username}. El enlace al grupo aparece en tu pedido. Si sales antes de la entrega, Roblox no permite enviarte los Robux.</p>
                </section>
              )}
              {ready && quote && recipient && (
                <section className="summary-box">
                  <h2>Resumen</h2>
                  <dl>
                    <div><dt>Robux netos</dt><dd>{formatRobux(quote.net)} R$</dd></div>
                    <div><dt>Destinatario</dt><dd>@{recipient.username}</dd></div>
                    <div><dt>Entrega</dt><dd>{method === "gamepass" ? "Gamepass" : "Grupo"}</dd></div>
                    {verification && <div><dt>Pase verificado</dt><dd>{verification.pass.name} · {formatRobux(verification.required)} R$</dd></div>}
                    {quote.discountMinor > 0 && <div><dt>Descuento</dt><dd>−<Money minor={quote.discountMinor} currency={currency} /></dd></div>}
                    <div className="summary-box__total"><dt>Total a Dussets</dt><dd><Money minor={quote.totalMinor} currency={currency} /></dd></div>
                  </dl>
                  <p className="muted">Si cambias la cantidad, el destinatario o el pase, hay que verificar de nuevo. El saldo y el cargo del método se ven al pagar.</p>
                  <button type="button" className="btn btn--primary btn--block" onClick={() => { addLine(); router.push("/checkout"); }}>
                    Ir al pago <ArrowRight size={17} className="arrow" aria-hidden="true" />
                  </button>
                  <button type="button" className="btn btn--secondary btn--block" onClick={() => { addLine(); toast("Robux en tu carrito", { label: "Ver carrito", onClick: () => setCartOpen(true) }); }}>
                    Añadir al carrito y seguir comprando
                  </button>
                </section>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
