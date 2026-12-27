"use client";

import { useState } from "react";
import { bogotaDate, type FinanceSettings, type PartnerId } from "@/server/domain/finance";
import { EMPTY_SPLIT, SaleSplitFields, splitBody } from "./SaleSplit";
import s from "./FinanceTab.module.css";

const METHODS = ["Nequi", "Bancolombia", "Bre-B", "Binance", "Efectivo", "Otro"];
const int = (v: string) => Number(v.replace(/\D/g, "")) || 0;
const empty = () => ({ key: crypto.randomUUID() as string, username: "", robux: "", product: "", cop: "", method: "Nequi", date: bogotaDate(new Date()), left: "", delivery: "Gamepass", announce: true });

/** Registrar una venta hecha por fuera de la página: crea el cliente, suma la plata y actualiza la cuenta de Roblox. */
export function ExternalSaleForm({ finance, act }: { finance: FinanceSettings; act: (body: unknown, ok?: string) => Promise<boolean> }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [v, setV] = useState(empty);
  const [partner, setPartner] = useState<PartnerId>("gerard");
  const [account, setAccount] = useState("");
  const [split, setSplit] = useState(EMPTY_SPLIT);
  const set = (p: Partial<ReturnType<typeof empty>>) => setV((x) => ({ ...x, ...p }));
  const ready = v.username.trim().length >= 3 && int(v.cop) > 0 && (int(v.robux) > 0 || v.product.trim()) && (!account || v.left !== "");
  if (!open) return <button type="button" className={s.primary} onClick={() => setOpen(true)}>+ Venta por fuera</button>;
  return (
    <form
      className={s.card}
      style={{ flexBasis: "100%" }}
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const ok = await act(
          { action: "externalSale", sale: { key: v.key, username: v.username.trim().replace(/^@/, ""), robux: int(v.robux), delivery: v.delivery, announce: v.announce, product: v.product.trim(), cop: int(v.cop), method: v.method, partner, date: v.date, account: account ? { id: account, left: int(v.left) } : null, split: splitBody(split) } },
          "Venta registrada",
        );
        setBusy(false);
        if (ok) { setV(empty()); setSplit(EMPTY_SPLIT); setOpen(false); }
      }}
    >
      <header className={s.sectionHead}><h3>Venta por fuera de la página</h3><button type="button" className={s.ghost} onClick={() => setOpen(false)}>Cerrar</button></header>
      <p className={s.muted}>Instagram, WhatsApp, Discord… Crea el cliente con su foto de Roblox, suma la venta y la plata en Finanzas.</p>
      <div className={s.inline}>
        <label className={s.field}><span>Usuario de Roblox del cliente</span><input className={s.in} required value={v.username} onChange={(e) => set({ username: e.target.value })} placeholder="usuario" autoCapitalize="off" spellCheck={false} maxLength={21} /></label>
        <label className={s.field}><span>Robux que recibió</span><input className={s.in} inputMode="numeric" value={v.robux} onChange={(e) => set({ robux: e.target.value.replace(/\D/g, "") })} placeholder="1000" /></label>
        <label className={s.field}><span>Entrega</span><select className={s.in} value={v.delivery} disabled={!int(v.robux)} onChange={(e) => set({ delivery: e.target.value })}><option>Gamepass</option><option>Grupo</option></select></label>
        <label className={s.field}><span>O producto (si no fueron Robux)</span><input className={s.in} value={v.product} disabled={int(v.robux) > 0} onChange={(e) => set({ product: e.target.value })} maxLength={80} /></label>
      </div>
      <div className={s.inline}>
        <label className={s.field}><span>Pagó (COP)</span><input className={s.in} required inputMode="numeric" value={v.cop} onChange={(e) => set({ cop: e.target.value.replace(/\D/g, "") })} placeholder="27000" /></label>
        <label className={s.field}><span>Pagó por</span><select className={s.in} value={v.method} onChange={(e) => set({ method: e.target.value })}>{METHODS.map((m) => <option key={m}>{m}</option>)}</select></label>
        <label className={s.field}><span>La plata le llegó a</span><select className={s.in} value={partner} onChange={(e) => setPartner(e.target.value as PartnerId)}>{finance.partners.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <label className={s.field}><span>Fecha</span><input className={s.in} type="date" required value={v.date} onChange={(e) => set({ date: e.target.value })} /></label>
      </div>
      <div className={s.inline}>
        <label className={s.field}><span>Entregado desde (opcional)</span><select className={s.in} value={account} onChange={(e) => setAccount(e.target.value)}><option value="">No cambiar ninguna cuenta</option>{finance.accounts.map((a) => <option key={a.id} value={a.id}>{a.username}</option>)}</select></label>
        {account && <label className={s.field}><span>Robux que le quedaron a esa cuenta</span><input className={s.in} required inputMode="numeric" value={v.left} onChange={(e) => set({ left: e.target.value.replace(/\D/g, "") })} placeholder="El saldo que muestra Roblox" /></label>}
      </div>
      <p className={s.label}>Costo y ganancia (opcional)</p>
      <SaleSplitFields value={split} onChange={setSplit} cop={int(v.cop)} receivedBy={partner} finance={finance} />
      <label className={s.inline}><input type="checkbox" checked={v.announce} onChange={(e) => set({ announce: e.target.checked })} /> <span>Mostrar en la página y en Discord (usuario tapado, sin el precio)</span></label>
      <div className={s.inline}><button className={s.primary} style={{ flex: "0 0 auto" }} disabled={busy || !ready}>{busy ? "Guardando…" : "Registrar venta"}</button></div>
    </form>
  );
}
