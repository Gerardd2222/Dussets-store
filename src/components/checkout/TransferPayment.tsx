"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, Check, Clock, Copy, Landmark, ShieldCheck, TriangleAlert, Wallet } from "lucide-react";
import { apiFetch } from "@/features/store/StoreProvider";
import { Money } from "@/components/ui/Money";
import { CURRENCY_EXPONENT, type CurrencyCode } from "@/server/domain/money";
import type { TransferAccount } from "@/server/store";

type Transfer = {
  ref: string;
  code: string;
  demo: boolean;
  method: "transferencia" | "binance";
  amountMinor: number;
  currency: CurrencyCode;
  status: string;
  expiresAt: string;
  claim: { at: string; reference: string; payer: string; bank: string } | null;
  rejection: string | null;
  lines: Array<{ name: string; quantity: number; recipient: string }>;
  payment: string;
};

function CopyBtn({ text, label }: { text: string; label: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button
      type="button"
      className="tp-copy"
      aria-label={`Copiar ${label}`}
      onClick={() => {
        void navigator.clipboard?.writeText(text).then(() => {
          setOk(true);
          setTimeout(() => setOk(false), 1500);
        });
      }}
    >
      {ok ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />} {ok ? "Copiado" : "Copiar"}
    </button>
  );
}

export function TransferPayment({ transfer: t0, accounts, demoAccounts }: { transfer: Transfer; accounts: TransferAccount[]; demoAccounts: boolean }) {
  const [t, setT] = useState(t0);
  const binance = t0.method === "binance";
  const [bank, setBank] = useState(accounts[0]?.bank ?? (binance ? "Binance" : "Nequi"));
  const [reference, setReference] = useState("");
  const [payer, setPayer] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const deadline = new Date(t.expiresAt).toLocaleString("es-CO", { weekday: "long", hour: "numeric", minute: "2-digit" });
  // Importe para copiar tal cual en la app: con decimales en USDT (12.50), entero en COP.
  const exp = CURRENCY_EXPONENT[t.currency];
  const amountPlain = exp ? (t.amountMinor / 10 ** exp).toFixed(exp) : String(t.amountMinor);

  if (t.payment === "paid" || t.status === "succeeded") {
    return (
      <section className="tp tp--done">
        <span className="tp__ok"><Check size={26} aria-hidden="true" /></span>
        <h1>Pago confirmado</h1>
        <p className="muted">Recibimos tu {binance ? "pago por Binance Pay" : "transferencia"} para {t.code}. Tu pedido ya está en la cola de entrega.</p>
        <Link href={`/cuenta/pedidos/${t.code}`} className="btn btn--primary">Ver mi pedido <ArrowRight size={16} aria-hidden="true" /></Link>
      </section>
    );
  }
  if (t.status !== "pending") {
    return (
      <section className="tp">
        <h1>{binance ? "Este pago ya no está abierto" : "Esta transferencia ya no está abierta"}</h1>
        {t.rejection && <p className="notice notice--warn">Motivo: {t.rejection}</p>}
        <p className="muted">Si ya enviaste el dinero, escríbenos en soporte con {binance ? "el ID de la orden de Binance Pay" : "la referencia de tu banco"} y el código {t.code}.</p>
        <Link href={`/cuenta/pedidos/${t.code}`} className="btn btn--secondary">Ver mi pedido</Link>
      </section>
    );
  }

  const claim = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const r = await apiFetch<{ claimedAt: string }>(`/api/transfers/${t.ref}`, { reference, payer, bank });
      setT({ ...t, claim: { at: r.claimedAt, reference, payer, bank } });
    } catch (e2) {
      setErr((e2 as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="tp">
      <header className="tp__head">
        <span className="tp__icon">{binance ? <Wallet size={22} aria-hidden="true" /> : <Landmark size={22} aria-hidden="true" />}</span>
        <div>
          <h1>{binance ? "Pago con Binance Pay" : "Transferencia directa"}</h1>
          <p className="muted">Pedido {t.code} · sin comisión</p>
        </div>
      </header>

      {demoAccounts && (
        <p className="notice notice--demo"><TriangleAlert size={16} aria-hidden="true" /> Demostración: estas cuentas son de ejemplo. <strong>No envíes dinero.</strong></p>
      )}

      {t.claim ? (
        <div className="tp-review">
          <Clock size={20} aria-hidden="true" />
          <div>
            <strong>{binance ? "Estamos revisando tu pago" : "Estamos revisando tu transferencia"}</strong>
            <p className="muted">Avisaste el pago con la referencia <strong>{t.claim.reference}</strong> desde {t.claim.payer} ({t.claim.bank}). Cuando lo veamos en nuestra cuenta, tu pedido pasa a entrega y te avisamos en tu panel.</p>
            <Link href={`/cuenta/pedidos/${t.code}`} className="link">Ver mi pedido</Link>
          </div>
        </div>
      ) : (
        <>
          <div className="tp-amount">
            <small className="muted">{binance ? "Envía exactamente" : "Transfiere exactamente"}</small>
            <strong><Money minor={t.amountMinor} currency={t.currency} /></strong>
            <CopyBtn text={amountPlain} label="importe" />
          </div>

          <ol className="tp-steps">
            <li>
              <span>1</span>
              <div>
                <strong>{binance ? "En Binance, entra a Pay → Enviar y usa este Pay ID" : "Envía el dinero a una de estas cuentas"}</strong>
                <ul className="tp-accounts">
                  {accounts.map((a) => (
                    <li key={`${a.bank}-${a.number}`}>
                      <div>
                        <strong>{a.bank}</strong> <small className="muted">· {a.kind}</small>
                        <p className="tp-number">{a.number}</p>
                        <small className="muted">Titular: {a.holder}</small>
                      </div>
                      <CopyBtn text={a.number.replace(/\s+/g, "")} label={`número de ${a.bank}`} />
                    </li>
                  ))}
                </ul>
              </div>
            </li>
            <li>
              <span>2</span>
              <div>
                <strong>{binance ? "En la nota del pago escribe tu código" : "En la descripción o mensaje escribe tu código"}</strong>
                <p className="tp-code">{t.code} <CopyBtn text={t.code} label="código del pedido" /></p>
              </div>
            </li>
            <li>
              <span>3</span>
              <div>
                <strong>{binance ? "Avísanos con el ID de la orden de Binance Pay" : "Avísanos con la referencia de tu banco"}</strong>
                <form className="tp-form" onSubmit={claim}>
                  {!binance && (
                    <div className="field">
                      <label htmlFor="tp-bank">¿Por dónde transferiste?</label>
                      <select id="tp-bank" value={bank} onChange={(e) => setBank(e.target.value)}>
                        {[...new Set([...accounts.map((a) => a.bank), "Otro banco"])].map((b) => <option key={b}>{b}</option>)}
                      </select>
                    </div>
                  )}
                  <div className="field">
                    <label htmlFor="tp-ref">{binance ? "ID de la orden (sale en el detalle del pago en Binance)" : "Referencia o número de comprobante"}</label>
                    <input id="tp-ref" value={reference} onChange={(e) => setReference(e.target.value)} placeholder={binance ? "Ej.: 312345678901234567" : "Ej.: M1234567 o 0098765"} required minLength={3} maxLength={60} autoComplete="off" />
                  </div>
                  <div className="field">
                    <label htmlFor="tp-payer">{binance ? "Tu usuario o Pay ID de Binance" : "Nombre o celular desde el que enviaste"}</label>
                    <input id="tp-payer" value={payer} onChange={(e) => setPayer(e.target.value)} placeholder={binance ? "Ej.: User-1a2b3 o 123456789" : "Ej.: Laura Gómez o 310 *** 4567"} required minLength={2} maxLength={80} autoComplete="off" />
                  </div>
                  {err && <p className="field__error" role="alert">{err}</p>}
                  <button className="btn btn--primary btn--block" disabled={busy}>{busy ? "Enviando…" : binance ? "Ya pagué, avisar" : "Ya transferí, avisar"}</button>
                </form>
              </div>
            </li>
          </ol>
          <p className="tp-foot"><ShieldCheck size={15} aria-hidden="true" /> Revisamos cada {binance ? "pago en nuestra cuenta de Binance" : "transferencia en nuestra cuenta"} antes de entregar. Tienes hasta el {deadline} para {binance ? "pagar" : "transferir"}; después el pedido vence sin cobro.</p>
        </>
      )}
    </section>
  );
}
