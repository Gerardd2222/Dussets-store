"use client";

import { useState } from "react";
import { splitSale, type FinanceSettings, type PartnerId } from "@/server/domain/finance";
import { formatMoney } from "@/server/domain/money";
import s from "./FinanceTab.module.css";

export interface SplitValue { cost: string; paidBy: PartnerId; half: boolean; settled: boolean }
export const EMPTY_SPLIT: SplitValue = { cost: "", paidBy: "gabo", half: true, settled: true };
const int = (v: string) => Number(v.replace(/\D/g, "")) || 0;
const cop = (n: number) => formatMoney(n, "COP");
/** Lo que se manda al servidor, o null si no se escribió el costo. */
export const splitBody = (v: SplitValue) => (int(v.cost) > 0 ? { ...v, cost: int(v.cost) } : null);

/** Cuánto costaron los Robux, quién los pagó y cómo se reparte la ganancia. Muestra el resultado antes de guardar. */
export function SaleSplitFields({ value: v, onChange, cop: paid, receivedBy, finance }: { value: SplitValue; onChange: (v: SplitValue) => void; cop: number; receivedBy: PartnerId; finance: FinanceSettings }) {
  const cost = int(v.cost);
  const name = (p: PartnerId) => finance.partners.find((x) => x.id === p)?.name ?? p;
  const r = cost && paid ? splitSale({ cop: paid, receivedBy, cost, paidBy: v.paidBy, half: v.half }) : null;
  return (
    <>
      <div className={s.inline}>
        <label className={s.field}><span>Costaron los Robux (COP)</span><input className={s.in} inputMode="numeric" value={v.cost} onChange={(e) => onChange({ ...v, cost: e.target.value.replace(/\D/g, "") })} placeholder="87000" /></label>
        <label className={s.field}><span>Los pagó</span><select className={s.in} value={v.paidBy} onChange={(e) => onChange({ ...v, paidBy: e.target.value as PartnerId })}>{finance.partners.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <label className={s.field}><span>La ganancia es</span><select className={s.in} value={v.half ? "half" : "all"} onChange={(e) => onChange({ ...v, half: e.target.value === "half" })}><option value="half">Mitad y mitad</option><option value="all">Toda de {name(v.paidBy)}</option></select></label>
        <label className={s.field}><span>La parte del otro</span><select className={s.in} value={v.settled ? "yes" : "no"} onChange={(e) => onChange({ ...v, settled: e.target.value === "yes" })}><option value="yes">Ya se la pasé</option><option value="no">Queda como deuda</option></select></label>
      </div>
      {r && (
        <p className={s.note} role="status">
          {r.profit >= 0 ? "Ganancia" : "Pérdida"}: <strong>{cop(Math.abs(r.profit))}</strong> · {finance.partners.map((p) => `${p.name} ${r.share[p.id] < 0 ? "−" : "+"}${cop(Math.abs(r.share[p.id]))}`).join(" · ")}
          {r.transfer && <> · {name(r.transfer.from)} {v.settled ? "le pasó" : "le debe"} a {name(r.transfer.to)} <strong>{cop(r.transfer.amount)}</strong>{v.paidBy === r.transfer.to ? ` (sus ${cop(cost)} y su parte)` : ""}</>}
        </p>
      )}
    </>
  );
}

/** Para una venta que ya estaba registrada. */
export function AddSplit({ id, cop: paid, receivedBy, finance, act }: { id: string; cop: number; receivedBy: PartnerId; finance: FinanceSettings; act: (body: unknown, ok?: string) => Promise<boolean> }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [v, setV] = useState(EMPTY_SPLIT);
  if (!open) return <button type="button" className={s.ghost} onClick={() => setOpen(true)}>Anotar costo y repartir</button>;
  return (
    <form style={{ display: "grid", gap: 8, width: "100%" }} onSubmit={async (e) => { e.preventDefault(); const split = splitBody(v); if (!split) return; setBusy(true); const ok = await act({ action: "externalSaleSplit", id, split }, "Costo y reparto anotados"); setBusy(false); if (ok) setOpen(false); }}>
      <SaleSplitFields value={v} onChange={setV} cop={paid} receivedBy={receivedBy} finance={finance} />
      <p className={s.muted}>Si ya anotaste estos movimientos a mano en Finanzas, quítalos primero para no contarlos dos veces.</p>
      <div className={s.inline}><button className={s.primary} style={{ flex: "0 0 auto" }} disabled={busy || !splitBody(v)}>{busy ? "Guardando…" : "Guardar"}</button><button type="button" className={s.ghost} onClick={() => setOpen(false)}>Cancelar</button></div>
    </form>
  );
}
