"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, BadgePercent, Check, ChevronDown, Crown, Headphones, Loader2, Rocket, Sparkles, Wallet } from "lucide-react";
import { apiFetch, useStore } from "@/features/store/StoreProvider";
import { Dialog } from "@/components/ui/Dialog";
import { Money } from "@/components/ui/Money";
import { LoginForm } from "@/components/account/LoginForm";

type Plan = "monthly" | "annual";
interface Info {
  rules: { enabled: boolean; name: string; monthlyMinor: number; firstMonthMinor: number; annualMinor: number; cashbackBonusBps: number; welcomeDiscountBps: number };
  prices: { monthly: number; monthlyRegular: number; annual: number; annualPerMonth: number; annualSavingPct: number; firstMonthApplies: boolean };
  state: { plan: Plan; since: string; until: string; welcomeUsed: boolean; active: boolean } | null;
  baseCashbackBps: number;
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
    apiFetch<{ quote: { id: string; methods: QuoteMethod[]; subtotalMinor: number } }>("/api/checkout/quote", { currency: "COP", country, lines: [{ kind: "membership", plan }] })
      .then((d) => { setQuote(d.quote); setMethod(d.quote.methods.find((m) => m.available)?.method ?? null); })
      .catch((e) => setErr((e as Error).message));
  }, [open, user, plan, country]);

  const fee = quote?.methods.find((m) => m.method === method);
  return (
    <Dialog open={open} onClose={onClose} label={`Suscribirme a ${info.rules.name}`} className="sub">
      <div className="sub__head">
        <span className="plus-ico" aria-hidden="true"><Crown size={22} /></span>
        <div><strong>{info.rules.name}</strong><span className="muted">{plan === "annual" ? "Plan anual · 12 meses" : info.prices.firstMonthApplies ? "Primer mes" : "Plan mensual · 1 mes"}</span></div>
      </div>
      <div className="sub__body">
        {!user ? (
          sessionLoaded && <><h3>Entra para suscribirte</h3><LoginForm compact onDone={() => {}} /></>
        ) : err ? (
          <p className="field__error" role="alert">{err}</p>
        ) : !quote ? (
          <p className="muted"><Loader2 size={16} className="spin" aria-hidden="true" /> Preparando tu suscripción…</p>
        ) : (
          <>
            <div className="paymethods" role="radiogroup" aria-label="Método de pago">
              {quote.methods.map((m) => (
                <label key={m.method} className={`paym ${method === m.method ? "is-on" : ""} ${m.available ? "" : "is-off"}`}>
                  <input type="radio" name="sub-pm" disabled={!m.available} checked={method === m.method} onChange={() => setMethod(m.method)} />
                  <span><strong>{m.name}</strong><small className="muted">{m.available ? (m.feeMinor ? <>Cargo <Money minor={m.feeMinor} currency="COP" /></> : "Sin cargo adicional") : m.reason}</small></span>
                </label>
              ))}
            </div>
            <dl className="sub__sum">
              <div><dt>{plan === "annual" ? "12 meses" : "1 mes"}</dt><dd><Money minor={quote.subtotalMinor} currency="COP" /></dd></div>
              {fee && fee.feeMinor > 0 && <div><dt>Cargo del método</dt><dd><Money minor={fee.feeMinor} currency="COP" /></dd></div>}
              <div className="sub__total"><dt>Total</dt><dd><Money minor={fee?.totalMinor ?? quote.subtotalMinor} currency="COP" /></dd></div>
            </dl>
            <label className="check"><input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} /> <span>Acepto los términos. La membresía no se renueva sola: te avisamos antes de que venza.</span></label>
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

export function PlusPage() {
  const { user } = useStore();
  const [info, setInfo] = useState<Info | null>(null);
  const [plan, setPlan] = useState<Plan>("monthly");
  const [open, setOpen] = useState(false);

  useEffect(() => {
    fetch("/api/membership").then((r) => r.json()).then(setInfo).catch(() => {});
  }, [user]);

  if (!info) return <p className="muted">Cargando…</p>;
  const r = info.rules;
  const benefits = [
    { icon: Wallet, title: `+${pct(r.cashbackBonusBps)} de cashback`, text: `Recibes ${pct(info.baseCashbackBps + r.cashbackBonusBps)} o más en saldo en cada compra (según tu nivel), en lugar de ${pct(info.baseCashbackBps)}.` },
    { icon: BadgePercent, title: `Cupón de bienvenida ${pct(r.welcomeDiscountBps)}`, text: "Descuento en tu siguiente compra de Robux o ítems apenas te suscribes." },
    { icon: Rocket, title: "Prioridad en entregas", text: "Tus pedidos van primero en la cola de entregas." },
    { icon: Headphones, title: "Soporte prioritario", text: "Tus mensajes se atienden primero en horario de soporte." },
    { icon: Sparkles, title: "Insignia Plus", text: "Se ve en tu cuenta y en tus reseñas." },
  ];
  const price = plan === "annual" ? info.prices.annual : info.prices.monthly;
  const active = info.state?.active;

  return (
    <div className="plus">
      <section className="plus__hero">
        <div className="plus__copy">
          <span className="pill"><Crown size={14} aria-hidden="true" /> {r.name}</span>
          <h1>Compra más, <span className="plus__hl"><BadgePercent size={44} aria-hidden="true" /> gana más</span></h1>
          <p>La membresía de Dussets: más cashback en cada compra, un cupón de bienvenida y prioridad en tus pedidos. {info.prices.firstMonthApplies ? <>Tu <strong>primer mes cuesta solo <Money minor={r.firstMonthMinor} currency="COP" /></strong>.</> : null}</p>
          <div className="btn-row">
            {active ? (
              <span className="plus__active"><Check size={16} aria-hidden="true" /> Activa hasta el {fmtDate(info.state!.until)}</span>
            ) : null}
            <button type="button" className="btn btn--primary" onClick={() => setOpen(true)}>{active ? "Renovar" : "Suscribirme"} <ArrowRight size={16} aria-hidden="true" /></button>
            <a href="#beneficios" className="btn btn--secondary">Ver beneficios <ChevronDown size={16} aria-hidden="true" /></a>
          </div>
        </div>

        <div className="plus__card">
          <div className="plus__card-head">
            <span className="plus-ico" aria-hidden="true"><Crown size={22} /></span>
            <div><small>{r.name.toUpperCase()}</small><strong>Membresía premium</strong></div>
          </div>
          <div className="seg plus__seg" role="tablist" aria-label="Plan">
            <button type="button" role="tab" aria-selected={plan === "monthly"} className={plan === "monthly" ? "is-on" : ""} onClick={() => setPlan("monthly")}>Mensual</button>
            <button type="button" role="tab" aria-selected={plan === "annual"} className={plan === "annual" ? "is-on" : ""} onClick={() => setPlan("annual")}>Anual <em>−{info.prices.annualSavingPct}%</em></button>
          </div>
          <div className="plus__price">
            <strong><Money minor={price} currency="COP" /></strong>
            <span>{plan === "annual" ? "/año" : info.prices.firstMonthApplies ? "primer mes" : "/mes"}</span>
          </div>
          <p className="muted plus__fine">
            {plan === "annual"
              ? <>Equivale a <Money minor={info.prices.annualPerMonth} currency="COP" /> al mes. Ahorras {info.prices.annualSavingPct} % frente al plan mensual.</>
              : info.prices.firstMonthApplies
                ? <>Después, <Money minor={info.prices.monthlyRegular} currency="COP" /> al mes si renuevas. No se cobra solo.</>
                : <>Pagas mes a mes. No se renueva sola: te avisamos antes de que venza.</>}
          </p>
          <ul className="plus__list">
            {benefits.map((b) => <li key={b.title}><span><b.icon size={16} aria-hidden="true" /></span>{b.title}</li>)}
          </ul>
          <button type="button" className="btn btn--primary btn--block" onClick={() => setOpen(true)}>{active ? "Renovar" : "Suscribirme"} · <Money minor={price} currency="COP" /></button>
        </div>
      </section>

      <section id="beneficios" className="plus__benefits">
        <h2>Lo que incluye</h2>
        <div className="plus__grid">
          {benefits.map((b) => (
            <article key={b.title} className="card plus__benefit">
              <span className="plus-ico plus-ico--sm" aria-hidden="true"><b.icon size={18} /></span>
              <h3>{b.title}</h3>
              <p className="muted">{b.text}</p>
            </article>
          ))}
        </div>
        <p className="muted plus__note">Ejemplo: en una compra de 100.000 COP recibes {(100_000 * (info.baseCashbackBps + r.cashbackBonusBps) / 10_000).toLocaleString("es-CO")} COP de saldo con Plus, frente a {(100_000 * info.baseCashbackBps / 10_000).toLocaleString("es-CO")} COP sin Plus. El cupón de bienvenida no se suma al descuento de referido: se aplica el mayor.</p>
      </section>

      <Subscribe open={open} onClose={() => setOpen(false)} plan={plan} info={info} />
    </div>
  );
}
