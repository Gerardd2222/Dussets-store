"use client";

import { useMemo, useState } from "react";
import { GROUP_PER_1000, adjustCash, bogotaDate, financeSummary, nextCharge, toCop, type FinanceSettings, type PartnerId, type PartnerSummary } from "@/server/domain/finance";
import { formatMoney, formatRobux, type CurrencyCode } from "@/server/domain/money";
import s from "./FinanceTab.module.css";

export interface FinanceData {
  settings: FinanceSettings;
  sales: {
    days: Array<{ date: string; cop: number }>;
    today: number;
    last7: number;
    total: number;
    orders: number;
    profit: number;
    withCost: number;
    otherCurrencyOrders: number;
    robuxSold: number;
    avgPer1000: number | null;
    recent: Array<{ id: string; code: string; what: string; cop: number | null; amountMinor: number; currency: CurrencyCode; at: string }>;
  };
}
type Act = (body: unknown, ok?: string) => Promise<boolean>;

const cop = (n: number) => formatMoney(Math.round(n), "COP");
const uid = () => Math.random().toString(36).slice(2, 10);
const fmtDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("es-CO", { day: "numeric", month: "short", timeZone: "UTC" });
const fmtFull = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const intOf = (v: string) => Number(v.replace(/[^\d-]/g, "")) || 0;

/** Gráfica de línea simple y sobria: ingresos reales de los últimos 14 días. */
function Chart({ days }: { days: Array<{ date: string; cop: number }> }) {
  const W = 640, H = 180, P = 8;
  const max = Math.max(1, ...days.map((d) => d.cop));
  const x = (i: number) => P + (i * (W - 2 * P)) / Math.max(1, days.length - 1);
  const y = (v: number) => H - P - (v / max) * (H - 2 * P);
  const line = days.map((d, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(d.cop).toFixed(1)}`).join(" ");
  const area = `${line} L${x(days.length - 1)},${H - P} L${x(0)},${H - P} Z`;
  return (
    <figure className={s.chart}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Ingresos de la tienda en los últimos 14 días">
        {[0.25, 0.5, 0.75].map((t) => <line key={t} x1={P} x2={W - P} y1={P + t * (H - 2 * P)} y2={P + t * (H - 2 * P)} className={s.grid} />)}
        <path d={area} className={s.area} />
        <path d={line} className={s.line} />
        {days.map((d, i) => d.cop > 0 && <circle key={d.date} cx={x(i)} cy={y(d.cop)} r={3} className={s.dot}><title>{`${fmtDay(d.date)}: ${cop(d.cop)}`}</title></circle>)}
      </svg>
      <figcaption className={s.axis}>{days.filter((_, i) => i % 2 === 1).map((d) => <span key={d.date}>{fmtDay(d.date)}</span>)}</figcaption>
    </figure>
  );
}

function PartnerCard({ p, gross, valuePer1000, busy, onCash }: { p: PartnerSummary; gross: boolean; valuePer1000: number; busy: boolean; onCash: (target: number) => Promise<boolean> }) {
  /** null = cerrado; texto = cuánto efectivo tiene de verdad. */
  const [cash, setCash] = useState<string | null>(null);
  const robuxValue = gross ? p.robuxGross : p.robuxNet;
  const projected = gross ? p.projected - p.robuxNet + p.robuxGross : p.projected;
  const pct = p.goal > 0 ? Math.max(0, Math.min(100, (projected / p.goal) * 100)) : 0;
  const missing = Math.max(0, p.goal - projected);
  return (
    <article className={s.card}>
      <header className={s.cardHead}>
        <div><p className={s.label}>{p.name}</p><p className={s.big}>{cop(projected)}</p></div>
        <span className={s.pill}>{pct.toLocaleString("es-CO", { maximumFractionDigits: 1 })} %</span>
      </header>
      <div className={s.bar} role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label={`Avance de ${p.name}`}><span style={{ width: `${pct}%` }} /></div>
      <p className={s.muted}>Meta {cop(p.goal)} · {p.daysLeft} días</p>
      {missing > 0 && (
        <div className={s.need}>
          <div><p className={s.label}>Robux por conseguir</p><p className={s.mid}>{formatRobux(gross ? Math.ceil((missing / valuePer1000) * 1_000) : p.robuxToSell)}</p></div>
          <div><p className={s.label}>Vendidos a clientes</p><p className={s.mid}>{formatRobux(Math.ceil((missing / valuePer1000) * 1_000))}</p></div>
        </div>
      )}
      <dl className={s.rows}>
        <div><dt>Robux <small>{formatRobux(p.robuxAvailable)} hoy{p.robuxPending ? ` + ${formatRobux(p.robuxPending)} por llegar` : ""}</small></dt><dd>{cop(robuxValue)}</dd></div>
        {p.robuxLate > 0 && <div><dt>Llegan después de la meta <small>no cuentan</small></dt><dd className={s.muted}>{formatRobux(p.robuxLate)} R$</dd></div>}
        <div><dt>Efectivo{p.cashMoved ? <small>{cop(p.cashBase)} inicial {p.cashMoved >= 0 ? "+" : "−"} {cop(Math.abs(p.cashMoved))} en movimientos</small> : null}</dt><dd className={p.cash < 0 ? s.neg : undefined}>{cop(p.cash)}{cash === null && <button type="button" className={s.edit} onClick={() => setCash("")} aria-label={`Corregir el efectivo de ${p.name}`}>Corregir</button>}</dd></div>
        <div><dt>{p.debtsNet >= 0 ? "Le deben" : "Debe"}</dt><dd className={p.debtsNet < 0 ? s.neg : undefined}>{p.debtsNet < 0 ? "−" : ""}{cop(Math.abs(p.debtsNet))}</dd></div>
        <div><dt>Gastos hasta la meta</dt><dd className={p.expenses ? s.neg : undefined}>{p.expenses ? "−" : ""}{cop(p.expenses)}</dd></div>
      </dl>
      {cash !== null && (
        <form className={s.need} style={{ gridTemplateColumns: "1fr" }} onSubmit={async (e) => { e.preventDefault(); if (cash !== "" && (await onCash(intOf(cash)))) setCash(null); }}>
          <div>
            <label className={s.field}><span>¿Cuánto efectivo tiene {p.name} ahora? (COP)</span>
              <input className={s.in} inputMode="numeric" autoFocus value={cash} placeholder="0" maxLength={12} onChange={(e) => setCash(e.target.value.replace(/\D/g, ""))} />
            </label>
            <p className={s.muted} style={{ margin: "8px 0" }}>La diferencia queda en el historial como «Ajuste de efectivo». Las ventas no cambian.</p>
            <span className={s.inline}>
              <button type="submit" className={s.primary} style={{ flex: "0 0 auto" }} disabled={busy || cash === ""}>{busy ? "Guardando…" : "Guardar"}</button>
              <button type="button" className={s.ghost} style={{ flex: "0 0 auto" }} onClick={() => setCash(null)}>Cancelar</button>
            </span>
          </div>
        </form>
      )}
      <footer className={s.cardFoot}>
        {missing > 0 ? (
          <>Faltan <strong>{cop(missing)}</strong> · {cop(p.daysLeft ? Math.ceil(missing / p.daysLeft) : missing)} por día · {formatRobux(p.daysLeft ? Math.ceil((gross ? (missing / valuePer1000) * 1_000 : p.robuxToSell) / p.daysLeft) : 0)} Robux por día</>
        ) : (
          <strong>Meta alcanzada</strong>
        )}
      </footer>
    </article>
  );
}

export function FinanceTab({ data, act }: { data: FinanceData; act: Act }) {
  const [draft, setDraft] = useState<FinanceSettings>(() => structuredClone(data.settings));
  const [gross, setGross] = useState(false);
  const [busy, setBusy] = useState(false);
  const [mv, setMv] = useState<{ partner: PartnerId; sign: 1 | -1; amount: string; note: string }>({ partner: "gerard", sign: 1, amount: "", note: "" });
  const dirty = JSON.stringify(draft) !== JSON.stringify(data.settings);
  const sum = useMemo(() => financeSummary(draft), [draft]);
  const names = Object.fromEntries(draft.partners.map((p) => [p.id, p.name])) as Record<PartnerId, string>;
  const set = (patch: Partial<FinanceSettings>) => setDraft((d) => ({ ...d, ...patch }));
  const editList = <K extends "accounts" | "expenses" | "debts">(k: K, i: number, patch: Partial<FinanceSettings[K][number]>) =>
    setDraft((d) => ({ ...d, [k]: d[k].map((x, j) => (j === i ? { ...x, ...patch } : x)) }));
  const removeFrom = (k: "accounts" | "expenses" | "debts", i: number) => setDraft((d) => ({ ...d, [k]: d[k].filter((_, j) => j !== i) }));
  const sales = data.sales;
  const save = async (next: FinanceSettings) => {
    const clean = { ...next, accounts: next.accounts.filter((a) => a.username.trim()), expenses: next.expenses.filter((e) => e.name.trim()) };
    const ok = await act({ action: "finance", finance: clean }, "Finanzas guardadas");
    if (ok) setDraft(structuredClone(clean));
    return ok;
  };
  const fixCash = async (partner: PartnerId, target: number) => {
    const next = adjustCash(draft, partner, target, uid(), bogotaDate(new Date()));
    if (next === draft) return true;
    setBusy(true);
    const ok = await save(next);
    setBusy(false);
    return ok;
  };
  const netPer1000 = (premium: boolean) => Math.min(draft.valuePer1000, (draft.valuePer1000 * draft.keepBps) / 10_000 / (premium ? 1 - draft.premiumDiscountBps / 10_000 : 1));
  const total = sum.partners.reduce((t, p) => t + (gross ? p.projected - p.robuxNet + p.robuxGross : p.projected), 0);

  return (
    <div className={s.fin}>
      <div className={s.top}>
        <div>
          <h2 className={s.title}>Finanzas</h2>
          <p className={s.muted}>Proyección al {fmtDay(draft.goalDate)} · hoy {fmtDay(sum.today)} · entre los dos {cop(total)}</p>
        </div>
        <div className={s.seg} role="radiogroup" aria-label="Cómo valorar los Robux">
          <button type="button" role="radio" aria-checked={!gross} onClick={() => setGross(false)}>Lo que les queda ({draft.keepBps / 100} %)</button>
          <button type="button" role="radio" aria-checked={gross} onClick={() => setGross(true)}>A precio de venta</button>
        </div>
      </div>
      {!gross && (
        <p className={s.note}>
          Entregar desde una cuenta personal es comprando el pase del cliente: Roblox se queda el 30 %. Para que reciba 1.000 Robux gastan 1.429. Por eso cada 1.000 Robux valen {cop(netPer1000(false))} en una cuenta normal y {cop(netPer1000(true))} en una con Premium, que paga los pases {draft.premiumDiscountBps / 100} % más baratos. A precio de venta serían {cop(draft.valuePer1000)}.
        </p>
      )}

      <section className={s.cols2}>{sum.partners.map((p) => <PartnerCard key={p.id} p={p} gross={gross} valuePer1000={draft.valuePer1000} busy={busy} onCash={(target) => fixCash(p.id, target)} />)}</section>

      <section className={s.card}>
        <header className={s.sectionHead}><h3>Efectivo</h3><span className={s.muted}>Registra la plata que entra o sale; se suma al efectivo de cada uno</span></header>
        <form
          className={s.inline}
          onSubmit={async (e) => {
            e.preventDefault();
            const amount = intOf(mv.amount);
            if (!amount) return;
            const next = { ...draft, movements: [{ id: uid(), partner: mv.partner, amount: mv.sign * Math.abs(amount), note: mv.note.trim() || (mv.sign > 0 ? "Entrada" : "Salida"), date: bogotaDate(new Date()) }, ...(draft.movements ?? [])] };
            setDraft(next);
            setBusy(true);
            if (await save(next)) setMv({ ...mv, amount: "", note: "" });
            setBusy(false);
          }}
        >
          <select className={s.in} value={mv.partner} onChange={(e) => setMv({ ...mv, partner: e.target.value as PartnerId })} aria-label="De quién">{draft.partners.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
          <select className={s.in} value={mv.sign} onChange={(e) => setMv({ ...mv, sign: Number(e.target.value) as 1 | -1 })} aria-label="Entra o sale"><option value={1}>Entra</option><option value={-1}>Sale</option></select>
          <input className={`${s.in} ${s.numIn}`} inputMode="numeric" placeholder="Monto COP" value={mv.amount} onChange={(e) => setMv({ ...mv, amount: e.target.value.replace(/\D/g, "") })} aria-label="Monto en COP" />
          <input className={s.in} placeholder="Nota (ej. venta 1.000 Robux)" value={mv.note} maxLength={80} onChange={(e) => setMv({ ...mv, note: e.target.value })} aria-label="Nota" />
          <button type="submit" className={s.primary} disabled={busy || !intOf(mv.amount)}>Agregar</button>
        </form>
        {(draft.movements ?? []).length ? (
          <ul className={s.list}>
            {(draft.movements ?? []).slice(0, 30).map((m) => (
              <li key={m.id}>
                <div><strong>{m.note}</strong><small className={s.muted}>{names[m.partner]} · {fmtFull(m.date)}</small></div>
                <span className={s.inline}>
                  <span className={m.amount < 0 ? s.neg : s.pos}>{m.amount < 0 ? "−" : "+"}{cop(Math.abs(m.amount))}</span>
                  <button type="button" className={s.x} onClick={() => setDraft({ ...draft, movements: (draft.movements ?? []).filter((x) => x.id !== m.id) })} aria-label={`Quitar ${m.note}`}>×</button>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className={s.empty}>Aún no hay movimientos. Cuando entre plata de una venta (o la saquen), regístrala aquí.</p>
        )}
      </section>

      <section className={s.card}>
        <header className={s.sectionHead}><h3>Ventas reales</h3><span className={s.muted}>Pedidos pagados en la página y ventas por fuera (se registran en Clientes)</span></header>
        <div className={s.kpis}>
          <div><p className={s.label}>Hoy</p><p className={s.mid}>{cop(sales.today)}</p></div>
          <div><p className={s.label}>Últimos 7 días</p><p className={s.mid}>{cop(sales.last7)}</p></div>
          <div><p className={s.label}>Total</p><p className={s.mid}>{cop(sales.total)}</p></div>
          <div><p className={s.label}>Pedidos pagados</p><p className={s.mid}>{sales.orders}</p></div>
          {sales.withCost > 0 && <div><p className={s.label}>Ganancia anotada</p><p className={s.mid}>{cop(sales.profit)}</p><small className={s.muted}>{sales.withCost} venta(s) con costo</small></div>}
          <div><p className={s.label}>Precio real por 1.000</p><p className={s.mid}>{sales.avgPer1000 ? cop(sales.avgPer1000) : "—"}</p></div>
        </div>
        <Chart days={sales.days} />
        {sales.recent.length ? (
          <ul className={s.list}>
            {sales.recent.map((r) => (
              <li key={r.id}><div><strong>{r.what}</strong><small className={s.muted}>{r.code} · {new Date(r.at).toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short" })}</small></div><span>{formatMoney(r.amountMinor, r.currency)}</span></li>
            ))}
          </ul>
        ) : (
          <p className={s.empty}>Aún no hay ventas pagadas. Aquí aparecerá cada pedido real, con su precio de verdad (27.000, 26.000 o con descuento).</p>
        )}
        {sales.otherCurrencyOrders > 0 && <p className={s.muted}>{sales.otherCurrencyOrders} pedido(s) en otras monedas no entran en estas sumas.</p>}
      </section>

      <section className={s.card}>
        <header className={s.sectionHead}><h3>Cuentas de Roblox</h3><button type="button" className={s.ghost} onClick={() => set({ accounts: [...draft.accounts, { id: uid(), username: "", owner: "gerard", balance: 0, pending: 0, pendingAt: null, premium: false, receives: true }] })}>+ Cuenta</button></header>
        <div className={s.tableWrap}>
          <table className={s.table}>
            <thead><tr><th>Cuenta</th><th>De</th><th className={s.num}>Disponibles</th><th className={s.num}>Por llegar</th><th>Llegan</th><th>Premium</th><th>Grupo</th><th>Recibe más</th><th>En uso</th><th className={s.num}>Valen</th><th /></tr></thead>
            <tbody>
              {draft.accounts.map((a, i) => (
                <tr key={a.id} className={a.active === false ? s.off : undefined}>
                  <td><input className={s.in} value={a.username} placeholder="Usuario" onChange={(e) => editList("accounts", i, { username: e.target.value })} aria-label="Usuario de Roblox" /></td>
                  <td><select className={s.in} value={a.owner} onChange={(e) => editList("accounts", i, { owner: e.target.value as PartnerId })} aria-label="Dueño">{draft.partners.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></td>
                  <td className={s.num}><input className={`${s.in} ${s.numIn}`} inputMode="numeric" value={a.balance} onChange={(e) => editList("accounts", i, { balance: Math.max(0, intOf(e.target.value)) })} aria-label="Robux disponibles" /></td>
                  <td className={s.num}><input className={`${s.in} ${s.numIn}`} inputMode="numeric" value={a.pending} onChange={(e) => editList("accounts", i, { pending: Math.max(0, intOf(e.target.value)) })} aria-label="Robux por llegar" /></td>
                  <td><input className={s.in} type="date" value={a.pendingAt ?? ""} onChange={(e) => editList("accounts", i, { pendingAt: e.target.value || null })} aria-label="Fecha en que llegan" /></td>
                  <td><input type="checkbox" checked={a.premium} onChange={(e) => editList("accounts", i, { premium: e.target.checked })} aria-label="Tiene Premium" /></td>
                  <td><input type="checkbox" checked={!!a.group} onChange={(e) => editList("accounts", i, { group: e.target.checked })} aria-label="Son Robux de un grupo" /></td>
                  <td><input type="checkbox" checked={a.receives} onChange={(e) => editList("accounts", i, { receives: e.target.checked })} aria-label="Recibe más Robux" /></td>
                  <td><input type="checkbox" checked={a.active !== false} onChange={(e) => editList("accounts", i, { active: e.target.checked })} aria-label="Cuenta en uso" /></td>
                  <td className={s.num}>{a.active === false ? <span className={s.muted}>no cuenta</span> : cop(((a.balance + a.pending) * (a.group ? GROUP_PER_1000 : gross ? draft.valuePer1000 : netPer1000(a.premium))) / 1_000)}</td>
                  <td><button type="button" className={s.x} onClick={() => removeFrom("accounts", i)} aria-label={`Quitar ${a.username}`}>×</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className={s.cols2}>
        <div className={s.card}>
          <header className={s.sectionHead}><h3>Gastos</h3><button type="button" className={s.ghost} onClick={() => set({ expenses: [...draft.expenses, { id: uid(), name: "", amount: 0, currency: "COP", period: "monthly", day: null, date: null, payer: "half" }] })}>+ Gasto</button></header>
          <ul className={s.editList}>
            {draft.expenses.map((e, i) => (
              <li key={e.id}>
                <input className={s.in} value={e.name} placeholder="Nombre" onChange={(v) => editList("expenses", i, { name: v.target.value })} aria-label="Nombre del gasto" />
                <div className={s.inline}>
                  <input className={`${s.in} ${s.numIn}`} inputMode="decimal" value={e.amount} onChange={(v) => editList("expenses", i, { amount: Number(v.target.value.replace(",", ".")) || 0 })} aria-label="Monto" />
                  <select className={s.in} value={e.currency} onChange={(v) => editList("expenses", i, { currency: v.target.value as "COP" | "USD" | "USDT" })} aria-label="Moneda"><option>COP</option><option>USD</option><option>USDT</option></select>
                  <select className={s.in} value={e.period} onChange={(v) => editList("expenses", i, { period: v.target.value as "monthly" | "once" })} aria-label="Frecuencia"><option value="monthly">Cada mes</option><option value="once">Una vez</option></select>
                  {e.period === "monthly" ? (
                    <>
                      <input className={`${s.in} ${s.numIn}`} inputMode="numeric" value={e.day ?? ""} placeholder="Día" onChange={(v) => editList("expenses", i, { day: v.target.value ? Math.min(31, Math.max(1, intOf(v.target.value))) : null })} aria-label="Día del mes en que se cobra" title="Día del mes en que se cobra" />
                      <input className={`${s.in} ${s.numIn}`} inputMode="numeric" value={e.everyMonths ?? 1} onChange={(v) => editList("expenses", i, { everyMonths: Math.min(60, Math.max(1, intOf(v.target.value) || 1)) })} aria-label="Cada cuántos meses" title="Cada cuántos meses (1 = cada mes, 24 = cada dos años)" />
                      <input className={s.in} type="date" value={e.from ?? ""} onChange={(v) => editList("expenses", i, { from: v.target.value || null })} aria-label="Se cobra desde" title="Se cobra desde (vacío = ya se cobra)" />
                    </>
                  ) : (
                    <input className={s.in} type="date" value={e.date ?? ""} onChange={(v) => editList("expenses", i, { date: v.target.value || null })} aria-label="Fecha" />
                  )}
                  <select className={s.in} value={e.payer} onChange={(v) => editList("expenses", i, { payer: v.target.value as PartnerId | "half" })} aria-label="Quién paga"><option value="half">Mitad y mitad</option>{draft.partners.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
                  <button type="button" className={s.x} onClick={() => removeFrom("expenses", i)} aria-label={`Quitar ${e.name}`}>×</button>
                </div>
                <small className={s.muted}>
                  {cop(toCop(e.amount, e.currency, draft.usdCop))}{e.currency !== "COP" ? ` (a ${cop(draft.usdCop)} el dólar)` : ""}
                  {e.period === "monthly"
                    ? ` · ${(e.everyMonths ?? 1) > 1 ? `cada ${e.everyMonths} meses, el ${e.day ?? "—"}` : e.day ? `el ${e.day} de cada mes` : "cada 30 días"}${e.from ? ` desde el ${fmtFull(e.from)}` : ""}`
                    : e.date ? ` · una vez, ${fmtFull(e.date)}` : ""}
                  {" · "}{(() => { const n = nextCharge(e, sum.today); return n ? <>próximo cobro: <strong>{fmtFull(n)}</strong></> : "sin más cobros"; })()}
                </small>
              </li>
            ))}
          </ul>
          {sum.partners.some((p) => p.expenseLines.length) && (
            <div className={s.upcoming}>
              <p className={s.label}>Próximos cobros hasta la meta</p>
              {sum.partners.flatMap((p) => p.expenseLines.map((x) => ({ ...x, who: p.name }))).sort((a, b) => a.date.localeCompare(b.date)).map((x, i) => (
                <p key={i}><span>{fmtDay(x.date)} · {x.name} · {x.who}</span><span>−{cop(x.cop)}</span></p>
              ))}
            </div>
          )}
        </div>

        <div className={s.card}>
          <header className={s.sectionHead}><h3>Socios, deudas y metas</h3></header>
          {draft.partners.map((p, i) => (
            <div key={p.id} className={s.partnerEdit}>
              <label className={s.field}><span>Nombre</span><input className={s.in} value={p.name} onChange={(e) => set({ partners: draft.partners.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} /></label>
              <label className={s.field}><span>Efectivo inicial (COP)</span><input className={`${s.in} ${s.numIn}`} inputMode="numeric" value={p.cash} onChange={(e) => set({ partners: draft.partners.map((x, j) => (j === i ? { ...x, cash: intOf(e.target.value) } : x)) })} /></label>
              <label className={s.field}><span>Meta (COP)</span><input className={`${s.in} ${s.numIn}`} inputMode="numeric" value={p.goal} onChange={(e) => set({ partners: draft.partners.map((x, j) => (j === i ? { ...x, goal: Math.max(0, intOf(e.target.value)) } : x)) })} /></label>
            </div>
          ))}
          <label className={s.field}><span>Fecha límite de las metas</span><input className={s.in} type="date" value={draft.goalDate} onChange={(e) => e.target.value && set({ goalDate: e.target.value })} /></label>

          <div className={s.sectionHead}><p className={s.label}>Deudas</p><button type="button" className={s.ghost} onClick={() => set({ debts: [...draft.debts, { id: uid(), from: "gerard", to: "gabo", amount: 0, note: "" }] })}>+ Deuda</button></div>
          {draft.debts.map((d, i) => (
            <div key={d.id} className={s.inline}>
              <select className={s.in} value={d.from} onChange={(e) => editList("debts", i, { from: e.target.value as PartnerId, to: e.target.value === "gerard" ? "gabo" : "gerard" })} aria-label="Quién debe">{draft.partners.map((p) => <option key={p.id} value={p.id}>{p.name} debe</option>)}</select>
              <span className={s.muted}>a {names[d.to]}</span>
              <input className={`${s.in} ${s.numIn}`} inputMode="numeric" value={d.amount} onChange={(e) => editList("debts", i, { amount: Math.max(0, intOf(e.target.value)) })} aria-label="Monto de la deuda" />
              <input className={s.in} value={d.note} placeholder="Nota" onChange={(e) => editList("debts", i, { note: e.target.value })} aria-label="Nota" />
              <button type="button" className={s.x} onClick={() => removeFrom("debts", i)} aria-label="Quitar deuda">×</button>
            </div>
          ))}

          <p className={s.label} style={{ marginTop: 18 }}>Cómo se calcula</p>
          <div className={s.inline}>
            <label className={s.field}><span>Venta de 1.000 Robux</span><input className={`${s.in} ${s.numIn}`} inputMode="numeric" value={draft.valuePer1000} onChange={(e) => set({ valuePer1000: Math.max(1, intOf(e.target.value)) })} /></label>
            <label className={s.field}><span>Les queda (%)</span><input className={`${s.in} ${s.numIn}`} inputMode="numeric" value={draft.keepBps / 100} onChange={(e) => set({ keepBps: Math.min(10_000, Math.max(1, intOf(e.target.value) * 100)) })} /></label>
            <label className={s.field}><span>Premium ahorra en pases (%)</span><input className={`${s.in} ${s.numIn}`} inputMode="numeric" value={draft.premiumDiscountBps / 100} onChange={(e) => set({ premiumDiscountBps: Math.min(5_000, Math.max(0, intOf(e.target.value) * 100)) })} /></label>
            <label className={s.field}><span>Dólar (COP)</span><input className={`${s.in} ${s.numIn}`} inputMode="numeric" value={draft.usdCop} onChange={(e) => set({ usdCop: Math.max(1, intOf(e.target.value)) })} /></label>
          </div>
        </div>
      </section>

      {dirty && (
        <div className={s.saveBar} role="status">
          <span>Tienes cambios sin guardar. Las cifras de arriba ya los incluyen.</span>
          <div className={s.inline}>
            <button type="button" className={s.ghost} onClick={() => setDraft(structuredClone(data.settings))}>Descartar</button>
            <button
              type="button"
              className={s.primary}
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                await save(draft);
                setBusy(false);
              }}
            >
              {busy ? "Guardando…" : "Guardar cambios"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
