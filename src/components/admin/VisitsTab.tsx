"use client";

import { useState } from "react";
import type { VisitRow } from "@/server/domain/geo";
import s from "./FinanceTab.module.css";

const RANGES = [["1", "Hoy"], ["7", "7 días"], ["30", "30 días"]] as const;

export function VisitsTab({ data }: { data: { since: string | null; ranges: Record<"1" | "7" | "30", VisitRow[]> } }) {
  const [range, setRange] = useState<"1" | "7" | "30">("7");
  const rows = data.ranges[range];
  const sum = (k: "visit" | "checkout" | "orders" | "paid" | "help") => rows.reduce((n, r) => n + r[k], 0);
  return (
    <section className={s.fin}>
      <div className={s.sectionHead}>
        <div>
          <h2 className={s.title}>Visitas por país</h2>
          <p className={s.muted}>{data.since ? `Se cuenta desde el ${data.since}.` : "Aún no hay visitas contadas."} Cada persona cuenta una vez al día.</p>
        </div>
        <div className={s.seg} role="radiogroup" aria-label="Periodo">
          {RANGES.map(([id, label]) => <button key={id} type="button" role="radio" aria-checked={range === id} onClick={() => setRange(id)}>{label}</button>)}
        </div>
      </div>
      {rows.length === 0 ? <p className={s.empty}>Sin visitas en este periodo.</p> : (
        <div className={s.card}>
          <div className={s.tableWrap}>
            <table className={s.table}>
              <thead><tr><th>País</th><th className={s.num}>Entraron</th><th className={s.num}>Llegaron al pago</th><th className={s.num}>Hicieron pedido</th><th className={s.num}>Pagaron</th><th className={s.num}>Pidieron otro medio</th></tr></thead>
              <tbody>
                {rows.map((r) => <tr key={r.country}><td>{r.name}</td><td className={s.num}>{r.visit}</td><td className={s.num}>{r.checkout}</td><td className={s.num}>{r.orders}</td><td className={s.num}>{r.paid}</td><td className={s.num}>{r.help}</td></tr>)}
              </tbody>
              <tfoot><tr><td><strong>Total</strong></td>{(["visit", "checkout", "orders", "paid", "help"] as const).map((k) => <td key={k} className={s.num}><strong>{sum(k)}</strong></td>)}</tr></tfoot>
            </table>
          </div>
        </div>
      )}
      <p className={s.muted}>El país sale de la zona horaria del celular o computador, así que es aproximado. No se guarda la IP ni quién fue. Las visitas del equipo con el panel abierto no cuentan.</p>
    </section>
  );
}
