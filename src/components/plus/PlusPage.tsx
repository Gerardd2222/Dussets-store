"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, BadgePercent, Check, Crown, Headphones, Loader2, Rocket, Sparkles, TrendingDown, Wallet } from "lucide-react";
import { apiFetch, useStore } from "@/features/store/StoreProvider";
import { Dialog } from "@/components/ui/Dialog";
import { Money } from "@/components/ui/Money";
import { LoginForm } from "@/components/account/LoginForm";
import { RobuxIcon } from "@/components/ui/RobuxIcon";
import { formatRobux, type CurrencyCode } from "@/server/domain/money";

type Plan = "monthly" | "annual";
interface Info {
  currency: CurrencyCode;
  rules: { enabled: boolean; name: string; monthlyMinor: number; firstMonthMinor: number; annualMinor: number; cashbackBonusBps: number; welcomeDiscountBps: number; wholesaleFromRobux: number };
  prices: { monthly: number; monthlyRegular: number; annual: number; annualPerMonth: number; annualSavingPct: number; firstMonthApplies: boolean };
  state: { plan: Plan; since: string; until: string; welcomeUsed: boolean; active: boolean } | null;
  baseCashbackBps: number;
  robux: { normal1000: number; tierFrom: number; tier1000: number } | null;
}
interface QuoteMethod { method: string; name: string; available: boolean; reason?: string; feeMinor: number; totalMinor: number }
const pct = (bps: number) => `${(bps / 100).toLocaleString("es-CO")} %`;
const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("es-CO", { day: "numeric", month: "long", year: "numeric" });

function Subscribe({ open, onClose, plan, info }: { open: boolean; onClose: () => void; plan: Plan; info: Info }) {
  const router = useRouter();
  const { user, sessionLoaded, country } = useStore();
  const [quote, setQuote] = useState<{ id: string; methods: QuoteMethod[]; subtotalMinor: number } | null>(null);
  const [method, setMethod] = useState<string | null>(null);
  const [terms, setTerms] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const idem = useRef(crypto.randomUUID());

  useEffect(() => {
    if (!open || !user) return;
    setErr(null);
    setQuote(null);
    apiFetch<{ quote: { id: string; methods: QuoteMethod[]; subtotalMinor: number } }>("/api/checkout/quote", { currency: info.currency, country, lines: [{ kind: "membership", plan }] })
      .then((d) => { setQuote(d.quote); setMethod(d.quote.methods.find((m) => m.available)?.method ?? null); })
      .catch((e) => setErr((e as Error).message));
  }, [open, user, plan, country, info.currency]);

  const fee = quote?.methods.find((m) => m.method === method);
  return (
    <Dialog open={open} onClose={onClose} label={`Activar ${info.rules.name}`} className="sub">
      <div className="sub__head">
        <span className="plus-ico" aria-hidden="true"><Crown size={20} /></span>
        <div><strong>{info.rules.name}</strong><span className="muted">{plan === "annual" ? "12 meses" : info.prices.firstMonthApplies ? "Primer mes" : "1 mes"}</span></div>
      </div>
      <div className="sub__body">
        {!user ? (
          sessionLoaded && <><h3>Entra para activarla</h3><LoginForm compact onDone={() => {}} /></>
        ) : err ? (
          <p className="field__error" role="alert">{err}</p>
        ) : !quote ? (
          <p className="muted"><Loader2 size={16} className="spin" aria-hidden="true" /> Preparando…</p>
        ) : (
          <>
            <div className="paymethods" role="radiogroup" aria-label="Método de pago">
              {quote.methods.map((m) => (
                <label key={m.method} className={`paym ${method === m.method ? "is-on" : ""} ${m.available ? "" : "is-off"}`}>
                  <input type="radio" name="sub-pm" disabled={!m.available} checked={method === m.method} onChange={() => setMethod(m.method)} />
                  <span><strong>{m.name}</strong><small className="muted">{m.available ? (m.feeMinor ? <>Cargo <Money minor={m.feeMinor} currency={info.currency} /></> : "Sin cargo adicional") : m.reason}</small></span>
                </label>
              ))}
            </div>
            <dl className="sub__sum">
              <div><dt>{plan === "annual" ? "12 meses" : "1 mes"}</dt><dd><Money minor={quote.subtotalMinor} currency={info.currency} /></dd></div>
              {fee && fee.feeMinor > 0 && <div><dt>Cargo del método</dt><dd><Money minor={fee.feeMinor} currency={info.currency} /></dd></div>}
              <div className="sub__total"><dt>Total</dt><dd><Money minor={fee?.totalMinor ?? quote.subtotalMinor} currency={info.currency} /></dd></div>
            </dl>
            <label className="check"><input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} /> <span>Acepto los términos. No se renueva sola: te avisamos antes de que venza.</span></label>
          </>
        )}
      </div>
      {user && quote && (
        <footer className="sub__foot">
          <button
            type="button"
            className="btn btn--primary btn--block"
            disabled={!terms || !method || busy}
            onClick={async () => {
              setBusy(true);
              setErr(null);
              try {
                const d = await apiFetch<{ redirectUrl: string }>("/api/checkout/order", { quoteId: quote.id, paymentMethod: method, useBalance: false, acceptTerms: true, idempotencyKey: idem.current });
                router.push(d.redirectUrl);
              } catch (e) {
                setErr((e as Error).message);
                setBusy(false);
              }
            }}
          >
            {busy ? <Loader2 size={16} className="spin" aria-hidden="true" /> : null} Pagar y activar <ArrowRight size={16} aria-hidden="true" />
          </button>
        </footer>
      )}
    </Dialog>
  );
}

/** Compara un mes comprando Robux por Gamepass sin Plus y con Plus, con los precios reales de la tienda. */
function Compare({ info }: { info: Info }) {
  const [robux, setRobux] = useState(1_000);
  if (!info.robux) return null;
  const r = info.rules;
  const per1000 = (n: number, member: boolean) => (n >= (member ? Math.min(info.robux!.tierFrom, r.wholesaleFromRobux) : info.robux!.tierFrom) ? info.robux!.tier1000 : info.robux!.normal1000);
  const without = Math.round((robux * per1000(robux, false)) / 1000);
  const withPlus = Math.round((robux * per1000(robux, true)) / 1000);
  const cbWithout = Math.floor((without * info.baseCashbackBps) / 10_000);
  const cbWith = Math.floor((withPlus * (info.baseCashbackBps + r.cashbackBonusBps)) / 10_000);
  const welcome = Math.floor((withPlus * r.welcomeDiscountBps) / 10_000);
  return (
    <section className="pcmp">
      <div className="pcmp__intro">
        <p className="eyebrow">Haz la cuenta</p>
        <h2>¿Cuánto te deja Plus?</h2>
        <p className="muted">Elige cuántos Robux compras al mes por Gamepass. Usamos los precios de hoy de la tienda.</p>
        <div className="pcmp__picks">
          {[500, 1_000, 1_500, 2_000, 4_000, 10_000].map((n) => (
            <button key={n} type="button" className={`qpick ${robux === n ? "is-on" : ""}`} onClick={() => setRobux(n)}><strong>{formatRobux(n)}</strong><small>Robux al mes</small></button>
          ))}
        </div>
      </div>
      <div className="pcmp__cols">
        <div className="pcmp__col">
          <span className="pcmp__tag">Sin Plus</span>
          <dl>
            <div><dt>Pagas</dt><dd><Money minor={without} currency={info.currency} /></dd></div>
            <div><dt>Te devolvemos</dt><dd>+<Money minor={cbWithout} currency={info.currency} /></dd></div>
          </dl>
        </div>
        <div className="pcmp__col pcmp__col--plus">
          <span className="pcmp__tag"><Crown size={13} aria-hidden="true" /> Con Plus</span>
          <dl>
            <div><dt>Pagas</dt><dd><Money minor={withPlus} currency={info.currency} /></dd></div>
            <div><dt>Te devolvemos</dt><dd>+<Money minor={cbWith} currency={info.currency} /></dd></div>
            <div><dt>Cupón (una sola vez)</dt><dd>−<Money minor={welcome} currency={info.currency} /></dd></div>
          </dl>
          <p className="pcmp__diff">Cada mes te quedan <strong><Money minor={without - withPlus + cbWith - cbWithout} currency={info.currency} /></strong> más a favor{welcome ? <>, y una sola vez <Money minor={welcome} currency={info.currency} /> por el cupón de bienvenida</> : null}.</p>
        </div>
      </div>
      <p className="muted pcmp__fine">Compáralo con el precio del plan ({info.prices.firstMonthApplies ? <><Money minor={r.firstMonthMinor} currency={info.currency} /> el primer mes, luego </> : null}<Money minor={r.monthlyMinor} currency={info.currency} /> al mes). Rinde más si compras seguido o en cantidades de {formatRobux(r.wholesaleFromRobux)} a {formatRobux(info.robux.tierFrom - 1)} Robux.</p>
    </section>
  );
}

export function PlusPage() {
  const { user, currency } = useStore();
  const [info, setInfo] = useState<Info | null>(null);
  const [plan, setPlan] = useState<Plan>("monthly");
  const [open, setOpen] = useState(false);

  useEffect(() => {
    fetch(`/api/membership?currency=${currency}`).then((r) => r.json()).then(setInfo).catch(() => {});
  }, [user, currency]);

  if (!info) return <p className="muted">Cargando…</p>;
  const r = info.rules;
  const active = info.state?.active;
  const buy = (p: Plan) => { setPlan(p); setOpen(true); };

  return (
    <div className="plus2">
      <section className="plus2__hero">
        <div className="plus2__copy">
          <p className="eyebrow">{r.name}</p>
          <h1>Paga menos por tus Robux. <span className="chrome-text">Recupera más en cada compra.</span></h1>
          <p className="muted">La membresía de Dussets para quienes compran seguido. {info.prices.firstMonthApplies ? <>Pruébala: el primer mes cuesta <strong><Money minor={r.firstMonthMinor} currency={info.currency} /></strong>.</> : null}</p>
          {active && <p className="plus2__active"><Check size={16} aria-hidden="true" /> Tu membresía está activa hasta el {fmtDate(info.state!.until)}.</p>}
        </div>
        <div className="mcard" aria-hidden="true">
          <span className="mcard__brand">DUSSETS</span>
          <span className="mcard__chip" />
          <span className="mcard__plus"><Crown size={16} /> PLUS</span>
          <span className="mcard__name">{user?.username ? `@${user.username}` : "TU NOMBRE AQUÍ"}</span>
          <span className="mcard__since">{active ? `HASTA ${new Date(info.state!.until).toLocaleDateString("es-CO", { month: "2-digit", year: "2-digit" })}` : "MIEMBRO"}</span>
        </div>
      </section>

      <section className="plans">
        <article className="plan">
          <h2>Mensual</h2>
          {info.prices.firstMonthApplies ? (
            <p className="plan__price"><strong><Money minor={r.firstMonthMinor} currency={info.currency} /></strong><span>primer mes</span></p>
          ) : (
            <p className="plan__price"><strong><Money minor={r.monthlyMinor} currency={info.currency} /></strong><span>/ mes</span></p>
          )}
          <p className="muted">{info.prices.firstMonthApplies ? <>Después <Money minor={r.monthlyMinor} currency={info.currency} /> al mes, solo si renuevas.</> : "Renuevas cuando quieras. Nada se cobra solo."}</p>
          <button type="button" className="btn btn--secondary btn--block" onClick={() => buy("monthly")}>{active ? "Renovar un mes" : "Empezar"}</button>
        </article>
        <article className="plan plan--best">
          <span className="plan__save">Ahorras <Money minor={r.monthlyMinor * 12 - r.annualMinor} currency={info.currency} /></span>
          <h2>Anual</h2>
          <p className="plan__price"><strong><Money minor={r.annualMinor} currency={info.currency} /></strong><span>/ año</span></p>
          <p className="muted">Sale a <Money minor={info.prices.annualPerMonth} currency={info.currency} /> al mes: {info.prices.annualSavingPct} % menos que pagar mes a mes.</p>
          <button type="button" className="btn btn--primary btn--block" onClick={() => buy("annual")}>{active ? "Renovar un año" : "Elegir anual"} <ArrowRight size={16} aria-hidden="true" /></button>
        </article>
      </section>

      <section className="perks2">
        <article className="perk2 perk2--wide">
          <div>
            <span className="perk2__ico"><TrendingDown size={18} aria-hidden="true" /></span>
            <h3>Precio rebajado desde {formatRobux(r.wholesaleFromRobux)} Robux</h3>
            <p className="muted">{info.robux ? <>Sin Plus, el precio de <Money minor={info.robux.tier1000} currency={info.currency} /> por 1.000 empieza en {formatRobux(info.robux.tierFrom)} Robux. Con Plus lo tienes desde {formatRobux(r.wholesaleFromRobux)}.</> : "Pagas el precio por volumen con menos Robux."}</p>
          </div>
          {info.robux && (
            <div className="perk2__demo">
              <div className="perk2__line"><span><RobuxIcon size={14} /> 1.000 Robux</span><s><Money minor={info.robux.normal1000} currency={info.currency} /></s></div>
              <div className="perk2__line perk2__line--plus"><span><Crown size={14} /> Con Plus</span><strong><Money minor={info.robux.tier1000} currency={info.currency} /></strong></div>
            </div>
          )}
        </article>
        <article className="perk2">
          <span className="perk2__ico"><Wallet size={18} aria-hidden="true" /></span>
          <h3>+{pct(r.cashbackBonusBps)} de saldo en cada compra</h3>
          <p className="muted">Recibes {pct(info.baseCashbackBps + r.cashbackBonusBps)} o más (según tu nivel) en vez de {pct(info.baseCashbackBps)}. Lo usas en tu próximo pedido.</p>
        </article>
        <article className="perk2">
          <span className="perk2__ico"><BadgePercent size={18} aria-hidden="true" /></span>
          <h3>{pct(r.welcomeDiscountBps)} de descuento, una sola vez</h3>
          <p className="muted">Al activar Plus por primera vez, tu siguiente compra de Robux o ítems lleva {pct(r.welcomeDiscountBps)} menos. Es un único cupón: no se repite en cada compra ni al renovar.</p>
        </article>
        <article className="perk2">
          <span className="perk2__ico"><Rocket size={18} aria-hidden="true" /></span>
          <h3>Tus pedidos, primero</h3>
          <p className="muted">Van delante en la cola de entregas.</p>
        </article>
        <article className="perk2">
          <span className="perk2__ico"><Headphones size={18} aria-hidden="true" /></span>
          <h3>Soporte primero</h3>
          <p className="muted">Tus mensajes se responden antes en horario de atención.</p>
        </article>
        <article className="perk2">
          <span className="perk2__ico"><Sparkles size={18} aria-hidden="true" /></span>
          <h3>Insignia Plus</h3>
          <p className="muted">Se ve en tu cuenta y junto a tus reseñas.</p>
        </article>
      </section>

      <Compare info={info} />

      <Subscribe open={open} onClose={() => setOpen(false)} plan={plan} info={info} />
    </div>
  );
}
