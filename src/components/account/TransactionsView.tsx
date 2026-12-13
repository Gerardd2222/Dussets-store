"use client";

import Link from "next/link";
import Image from "next/image";
import { useMemo, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, Wallet, Search, Download, ChevronDown, Copy, Check, FlaskConical, Receipt } from "lucide-react";
import { Money } from "@/components/ui/Money";
import type { CurrencyCode } from "@/server/domain/money";

// Misma forma que Transaction en src/server/account.ts (solo datos serializables).
type TxStatus = "pending" | "ok" | "failed" | "expired" | "cancelled";
export interface TxView {
  id: string;
  type: "payment" | "refund" | "balance";
  title: string;
  at: string;
  updatedAt: string;
  amountMinor: number;
  currency: CurrencyCode;
  status: TxStatus;
  statusLabel: string;
  demo: boolean;
  order: null | {
    code: string;
    items: Array<{ name: string; image: string | null; quantity: number; totalMinor: number; recipient: string; detail: string | null }>;
    subtotalMinor: number;
    discountMinor: number;
    feeMinor: number;
    balanceAppliedMinor: number;
    totalMinor: number;
  };
  method: string | null;
  gateway: string | null;
  reference: string;
  externalRef: string | null;
  note: string | null;
  timeline: Array<{ at: string; label: string }>;
}

const FILTERS = [
  { id: "all", label: "Todo" },
  { id: "payment", label: "Pagos" },
  { id: "refund", label: "Reembolsos" },
  { id: "balance", label: "Saldo y cashback" },
] as const;
const STATUS_FILTERS: Array<{ id: "any" | TxStatus; label: string }> = [
  { id: "any", label: "Cualquier estado" },
  { id: "ok", label: "Completadas" },
  { id: "pending", label: "Pendientes" },
  { id: "failed", label: "Rechazadas" },
  { id: "expired", label: "Vencidas" },
];

const fmtDate = (iso: string) => new Date(iso).toLocaleString("es-CO", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const monthKey = (iso: string) => {
  const m = new Date(iso).toLocaleDateString("es-CO", { month: "long", year: "numeric" });
  return m.charAt(0).toUpperCase() + m.slice(1);
};

function TypeIcon({ t }: { t: TxView }) {
  const Icon = t.type === "payment" ? ArrowUpRight : t.type === "refund" ? ArrowDownLeft : Wallet;
  return <span className={`tx__icon tx__icon--${t.type}`} aria-hidden="true"><Icon size={18} /></span>;
}

function CopyRef({ value }: { value: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button type="button" className="tx__copy" onClick={() => navigator.clipboard?.writeText(value).then(() => { setOk(true); setTimeout(() => setOk(false), 1400); }).catch(() => {})} aria-label={`Copiar ${value}`}>
      {ok ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
    </button>
  );
}

function toCsv(rows: TxView[]): string {
  const esc = (v: string | number | null) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const head = ["Fecha", "Tipo", "Concepto", "Pedido", "Método", "Estado", "Importe (unidades mínimas)", "Moneda", "Referencia"];
  const type = { payment: "Pago", refund: "Reembolso", balance: "Saldo" } as const;
  return [head, ...rows.map((t) => [t.at, type[t.type], t.title, t.order?.code ?? "", t.method ?? "", t.statusLabel, t.amountMinor, t.currency, t.reference])]
    .map((r) => r.map(esc).join(","))
    .join("\n");
}

export function TransactionsView({ items, totals }: { items: TxView[]; totals: { spentMinor: number; refundedMinor: number; cashbackMinor: number; pendingCount: number } }) {
  const [type, setType] = useState<(typeof FILTERS)[number]["id"]>("all");
  const [status, setStatus] = useState<"any" | TxStatus>("any");
  const [q, setQ] = useState("");

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return items.filter(
      (t) =>
        (type === "all" || t.type === type) &&
        (status === "any" || t.status === status) &&
        (!needle || t.title.toLowerCase().includes(needle) || t.order?.code.toLowerCase().includes(needle) || t.reference.toLowerCase().includes(needle) || t.order?.items.some((i) => i.name.toLowerCase().includes(needle) || i.recipient.toLowerCase().includes(needle))),
    );
  }, [items, type, status, q]);

  const groups = useMemo(() => {
    const m = new Map<string, TxView[]>();
    for (const t of shown) {
      const k = monthKey(t.at);
      m.set(k, [...(m.get(k) ?? []), t]);
    }
    return [...m.entries()];
  }, [shown]);

  const download = () => {
    const blob = new Blob(["﻿" + toCsv(shown)], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `dussets-transacciones-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="txv">
      <div className="kpis kpis--4">
        <div className="kpi kpi--accent"><small>Total pagado</small><strong><Money minor={totals.spentMinor} currency="COP" /></strong><small className="muted">Pagos aprobados</small></div>
        <div className="kpi"><small>Reembolsado</small><strong><Money minor={totals.refundedMinor} currency="COP" /></strong><small className="muted">Devuelto a tu método de pago</small></div>
        <div className="kpi"><small>Cashback ganado</small><strong><Money minor={totals.cashbackMinor} currency="COP" /></strong><small className="muted">Disponible y pendiente</small></div>
        <div className={`kpi ${totals.pendingCount ? "kpi--warn" : ""}`}><small>Pagos en proceso</small><strong>{totals.pendingCount}</strong><small className="muted">Esperando confirmación</small></div>
      </div>

      <div className="txv__bar">
        <div className="chips" role="tablist" aria-label="Tipo de transacción">
          {FILTERS.map((f) => (
            <button key={f.id} type="button" role="tab" aria-selected={type === f.id} className={`chip ${type === f.id ? "is-on" : ""}`} onClick={() => setType(f.id)}>
              {f.label} <span className="chip__n">{f.id === "all" ? items.length : items.filter((t) => t.type === f.id).length}</span>
            </button>
          ))}
        </div>
        <div className="txv__tools">
          <label className="field-search field-search--sm">
            <Search size={16} aria-hidden="true" />
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Pedido, producto o usuario" aria-label="Buscar transacción" />
          </label>
          <select value={status} onChange={(e) => setStatus(e.target.value as typeof status)} aria-label="Estado" className="select-sm">
            {STATUS_FILTERS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
          <button type="button" className="btn btn--secondary btn--sm" onClick={download} disabled={!shown.length}><Download size={15} aria-hidden="true" /> CSV</button>
        </div>
      </div>

      {!items.length ? (
        <div className="empty-state empty-state--left tx-empty">
          <Receipt size={28} aria-hidden="true" />
          <strong>Todavía no hay transacciones.</strong>
          <p className="muted">Aquí verás cada pago, reembolso y movimiento de saldo con todos sus detalles.</p>
          <div className="btn-row"><Link href="/juegos" className="btn btn--secondary">Ver juegos</Link><Link href="/robux" className="btn btn--primary">Comprar Robux</Link></div>
        </div>
      ) : !shown.length ? (
        <p className="muted">Ninguna transacción coincide con los filtros.</p>
      ) : (
        groups.map(([month, list]) => {
          const net = list.filter((t) => t.status === "ok" && t.currency === "COP").reduce((s, t) => s + t.amountMinor, 0);
          return (
            <section key={month} className="txg">
              <header className="txg__head">
                <h3>{month}</h3>
                <span className="muted">{list.length} {list.length === 1 ? "movimiento" : "movimientos"} · neto <Money minor={net} currency="COP" /></span>
              </header>
              <ul className="txlist">
                {list.map((t) => (
                  <li key={t.id}>
                    <details className={`tx tx--${t.status}`}>
                      <summary>
                        <TypeIcon t={t} />
                        <span className="tx__main">
                          <strong>{t.title}</strong>
                          <span className="muted">
                            {fmtDate(t.at)}
                            {t.order && <> · {t.order.code}</>}
                            {t.method && <> · {t.method}</>}
                          </span>
                        </span>
                        {t.order?.items[0]?.image && (
                          <span className="tx__thumbs" aria-hidden="true">
                            {t.order.items.slice(0, 3).map((i, n) => i.image && <Image key={n} src={i.image} alt="" width={32} height={32} />)}
                          </span>
                        )}
                        <span className={`tx__status tx__status--${t.status}`}>{t.statusLabel}</span>
                        <span className={`tx__amount ${t.amountMinor > 0 ? "is-in" : ""} ${t.status === "failed" || t.status === "expired" || t.status === "cancelled" ? "is-void" : ""}`}>
                          {t.amountMinor > 0 ? "+" : "−"}
                          <Money minor={Math.abs(t.amountMinor)} currency={t.currency} />
                        </span>
                        <ChevronDown size={16} className="tx__chev" aria-hidden="true" />
                      </summary>

                      <div className="tx__body">
                        {t.demo && <p className="notice notice--demo"><FlaskConical size={14} aria-hidden="true" /> Transacción de demostración: no se movió dinero real.</p>}
                        <div className="tx__cols">
                          <div>
                            {t.order && (
                              <>
                                <h4>Productos</h4>
                                <ul className="tx__items">
                                  {t.order.items.map((i, n) => (
                                    <li key={n}>
                                      {i.image ? <Image src={i.image} alt="" width={44} height={44} /> : <span className="tx__ph" aria-hidden="true" />}
                                      <span>
                                        <strong>{i.quantity > 1 ? `${i.quantity} × ` : ""}{i.name}</strong>
                                        <small className="muted">Para @{i.recipient}{i.detail ? ` · ${i.detail}` : ""}</small>
                                      </span>
                                      <Money minor={i.totalMinor} currency={t.currency} />
                                    </li>
                                  ))}
                                </ul>
                                <dl className="tx__sum">
                                  <div><dt>Subtotal</dt><dd><Money minor={t.order.subtotalMinor} currency={t.currency} /></dd></div>
                                  {t.order.discountMinor > 0 && <div><dt>Descuento</dt><dd>−<Money minor={t.order.discountMinor} currency={t.currency} /></dd></div>}
                                  <div><dt>Cargo del método</dt><dd><Money minor={t.order.feeMinor} currency={t.currency} /></dd></div>
                                  {t.order.balanceAppliedMinor > 0 && <div><dt>Saldo usado</dt><dd>−<Money minor={t.order.balanceAppliedMinor} currency={t.currency} /></dd></div>}
                                  <div className="tx__total"><dt>Total</dt><dd><Money minor={t.order.totalMinor} currency={t.currency} /></dd></div>
                                </dl>
                              </>
                            )}
                            {t.note && <p className="tx__note">{t.note}</p>}
                          </div>
                          <div>
                            <h4>Detalles</h4>
                            <dl className="tx__dl">
                              <div><dt>Estado</dt><dd><span className={`tx__status tx__status--${t.status}`}>{t.statusLabel}</span></dd></div>
                              {t.method && <div><dt>Método</dt><dd>{t.method}</dd></div>}
                              {t.gateway && <div><dt>Procesado por</dt><dd>{t.gateway}</dd></div>}
                              <div><dt>Fecha</dt><dd>{fmtDate(t.at)}</dd></div>
                              {t.updatedAt !== t.at && <div><dt>Última actualización</dt><dd>{fmtDate(t.updatedAt)}</dd></div>}
                              <div><dt>Referencia</dt><dd className="mono">{t.reference} <CopyRef value={t.reference} /></dd></div>
                              {t.externalRef && <div><dt>Id en la pasarela</dt><dd className="mono">{t.externalRef}</dd></div>}
                            </dl>
                            <h4>Línea de tiempo</h4>
                            <ol className="tx__tl">
                              {t.timeline.map((e, n) => <li key={n}><span>{e.label}</span><time className="muted" dateTime={e.at}>{fmtDate(e.at)}</time></li>)}
                            </ol>
                            {t.order && <Link href={`/cuenta/pedidos/${t.order.code}`} className="btn btn--secondary btn--sm">Ver pedido {t.order.code}</Link>}
                          </div>
                        </div>
                      </div>
                    </details>
                  </li>
                ))}
              </ul>
            </section>
          );
        })
      )}
    </div>
  );
}
