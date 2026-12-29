"use client";

import { useMemo, useState } from "react";
import { CRM_TAGS, type Customer } from "@/server/domain/crm";
import { formatMoney, formatRobux, type CurrencyCode } from "@/server/domain/money";
import { OVERALL_LABEL } from "@/server/domain/lifecycle";
import type { FinanceSettings } from "@/server/domain/finance";
import { ExternalSaleForm } from "./ExternalSaleForm";
import { AddSplit } from "./SaleSplit";
import s from "./FinanceTab.module.css";

export interface CrmData {
  customers: Customer[];
  totals: { customers: number; buyers: number; repeat: number; revenueCop: number; avgTicketCop: number; repeatRatePct: number };
  follow: { unpaid: Customer[]; inactive: Customer[]; topMonth: Customer[] };
  includeDemo: boolean;
}
type Act = (body: unknown, ok?: string) => Promise<boolean>;

const cop = (n: number) => formatMoney(Math.round(n), "COP");
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric" }) : "—");
const SEGMENTS: Record<Customer["segments"][number], string> = {
  comprador: "Compradores",
  recurrente: "Recurrentes (2+ pedidos)",
  sin_compra: "Sin compras",
  pago_pendiente: "Pago pendiente",
  inactivo: "Inactivos +30 días",
  nuevo: "Nuevos (7 días)",
};
const STATUS: Record<string, string> = { ...OVERALL_LABEL, cancelled: "Cancelado" };
const other = (c: Customer) =>
  Object.entries(c.spentOther)
    .map(([cur, minor]) => formatMoney(minor!, cur as CurrencyCode))
    .join(" + ");

/** Foto de Roblox del cliente; sin foto, su inicial. */
function Photo({ c, size }: { c: Customer; size: number }) {
  const [broken, setBroken] = useState(false);
  const st = { width: size, height: size };
  // eslint-disable-next-line @next/next/no-img-element
  return c.avatar && !broken ? <img src={c.avatar} alt="" className={s.photo} style={st} loading="lazy" onError={() => setBroken(true)} /> : <span className={s.photo} style={st} aria-hidden="true">{c.name[0]?.toUpperCase()}</span>;
}

function Detail({ c, finance, act, onClose }: { c: Customer; finance: FinanceSettings; act: Act; onClose: () => void }) {
  const [note, setNote] = useState(c.note);
  const [tags, setTags] = useState<string[]>(c.tags);
  const [custom, setCustom] = useState("");
  const [prior, setPrior] = useState(String(c.priorOrders ?? 0));
  const [reply, setReply] = useState<Record<string, string>>({});
  const dirty = note !== c.note || JSON.stringify(tags) !== JSON.stringify(c.tags);
  const toggle = (t: string) => setTags((x) => (x.includes(t) ? x.filter((y) => y !== t) : [...x, t]));
  const allTags = [...new Set([...CRM_TAGS, ...tags])];
  return (
    <section className={s.card} aria-label={`Ficha de ${c.name}`}>
      <header className={s.sectionHead}>
        <div className={s.who}><Photo c={c} size={56} /><div>
          <h3>{c.name} {c.plus && <span className={s.pill}>Plus</span>} <span className={s.pill}>{c.level}</span> {c.blocked && <span className={s.pill}>Bloqueado</span>}</h3>
          <p className={s.muted}>{c.email || "—"} · cliente desde {when(c.createdAt)}{c.roblox.length ? ` · Roblox: ${c.roblox.join(", ")}` : ""}</p>
        </div></div>
        <div className={s.inline}>
          {!c.external && <button type="button" className={s.ghost} onClick={() => { if (c.blocked || confirm(`¿Bloquear a ${c.name}? No podrá hacer pedidos ni pagar.`)) void act({ action: "blockUser", userId: c.id, blocked: !c.blocked }, c.blocked ? "Cliente desbloqueado" : "Cliente bloqueado"); }}>{c.blocked ? "Desbloquear" : "Bloquear compras"}</button>}
          <button type="button" className={s.ghost} onClick={onClose}>Cerrar</button>
        </div>
      </header>
      {c.blocked && <p className={s.muted}>No puede comprar. Motivo: {c.blocked}</p>}

      <div className={s.kpis}>
        <div><p className={s.label}>Gastado</p><p className={s.mid}>{cop(c.spentCop)}</p>{other(c) && <small className={s.muted}>+ {other(c)}</small>}</div>
        <div><p className={s.label}>Pedidos pagados</p><p className={s.mid}>{c.paidOrders}</p></div>
        <div><p className={s.label}>Ticket promedio</p><p className={s.mid}>{c.avgTicketCop ? cop(c.avgTicketCop) : "—"}</p></div>
        <div><p className={s.label}>Robux comprados</p><p className={s.mid}>{formatRobux(c.robuxBought)}</p></div>
        <div><p className={s.label}>Última compra</p><p className={s.mid}>{c.daysSinceLast == null ? "—" : c.daysSinceLast === 0 ? "Hoy" : `Hace ${c.daysSinceLast} d`}</p></div>
      </div>

      <div className={s.cols2}>
        <div>
          <p className={s.label}>Pedidos</p>
          {c.orders.length ? (
            <ul className={s.list}>
              {c.orders.map((o) => (
                <li key={o.externalId ?? o.code} style={o.external && o.external.profit == null ? { flexWrap: "wrap" } : undefined}>
                  <div><strong>{o.what}</strong><small className={s.muted}>{o.code} · {when(o.createdAt)} · {STATUS[o.status] ?? o.status}{o.external?.profit != null ? ` · Ganancia ${cop(o.external.profit)}` : ""}</small></div>
                  <span className={s.inline}>
                    <span>{formatMoney(o.totalMinor, o.currency)}</span>
                    {o.externalId && <button type="button" className={s.x} aria-label={`Quitar venta ${o.what}`} onClick={() => { if (confirm("¿Quitar esta venta, su entrada de efectivo y su reparto? Los Robux de la cuenta se corrigen a mano en Finanzas.")) void act({ action: "externalSaleRemove", id: o.externalId }, "Venta quitada"); }}>×</button>}
                  </span>
                  {o.externalId && o.external && o.external.profit == null && <AddSplit id={o.externalId} cop={o.totalMinor} receivedBy={o.external.partner} finance={finance} act={act} />}
                </li>
              ))}
            </ul>
          ) : (
            <p className={s.empty}>Aún no ha hecho pedidos.</p>
          )}
        </div>
        <div>
          {!c.external && (
            <form style={{ marginBottom: 14 }} onSubmit={(e) => { e.preventDefault(); void act({ action: "priorOrders", userId: c.id, count: Number(prior) || 0 }, "Pedidos anteriores guardados"); }}>
              <p className={s.label}>Pedidos anteriores, por fuera de la página</p>
              <div className={s.inline}>
                <input className={s.in} style={{ width: 80 }} inputMode="numeric" value={prior} maxLength={2} onChange={(e) => setPrior(e.target.value.replace(/\D/g, ""))} aria-label="Cantidad de pedidos anteriores" />
                <button type="submit" className={s.ghost} disabled={(Number(prior) || 0) === (c.priorOrders ?? 0)}>Guardar</button>
              </div>
              <small className={s.muted}>Solo suben su nivel. No cambian Finanzas.</small>
            </form>
          )}
          <p className={s.label}>Notas del equipo</p>
          <textarea className={`${s.in} ${s.area2}`} value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} placeholder="Ej.: compra cada viernes, prefiere Gamepass, tiene 2 cuentas de Roblox…" aria-label="Notas sobre el cliente" />
          <p className={s.label} style={{ marginTop: 10 }}>Etiquetas</p>
          <div className={s.chips}>
            {allTags.map((t) => (
              <button key={t} type="button" className={s.chip} aria-pressed={tags.includes(t)} onClick={() => toggle(t)}>{t}</button>
            ))}
          </div>
          <form className={s.inline} style={{ marginTop: 8 }} onSubmit={(e) => { e.preventDefault(); const t = custom.trim(); if (t && !tags.includes(t)) setTags([...tags, t]); setCustom(""); }}>
            <input className={s.in} value={custom} maxLength={30} placeholder="Otra etiqueta" onChange={(e) => setCustom(e.target.value)} aria-label="Nueva etiqueta" />
            <button type="submit" className={s.ghost} disabled={!custom.trim()}>Añadir</button>
          </form>
          <div className={s.inline} style={{ marginTop: 10 }}>
            <button type="button" className={s.primary} disabled={!dirty} onClick={() => void act({ action: "crmNote", userId: c.id, note: note.trim(), tags }, "Notas guardadas")}>Guardar notas</button>
            {c.noteUpdatedAt && <small className={s.muted}>Última edición: {when(c.noteUpdatedAt)}</small>}
          </div>
        </div>
      </div>

      <div>
        <p className={s.label}>Conversaciones</p>
        {c.conversations.length ? (
          c.conversations.map((cv) => (
            <div key={cv.id} className={s.convo}>
              <p className={s.muted}>Chat del {when(cv.updatedAt)} · {cv.status === "waiting_human" ? "esperando respuesta" : cv.status === "closed" ? "cerrado" : "abierto"}</p>
              <ul className={s.msgs}>
                {cv.messages.map((m, i) => (
                  <li key={i} className={m.role === "user" ? s.msgIn : s.msgOut}><small>{m.role === "user" ? c.name : m.role === "agent" ? "Equipo" : "Asistente"}</small>{m.text}</li>
                ))}
              </ul>
              <div className={s.inline}>
                <input className={s.in} value={reply[cv.id] ?? ""} placeholder="Escribirle (le llega a su chat en la tienda)" onChange={(e) => setReply({ ...reply, [cv.id]: e.target.value })} aria-label="Respuesta" />
                <button type="button" className={s.primary} disabled={(reply[cv.id] ?? "").trim().length < 2} onClick={async () => { if (await act({ action: "reply", conversationId: cv.id, text: reply[cv.id]!.trim() }, "Mensaje enviado")) setReply({ ...reply, [cv.id]: "" }); }}>Enviar</button>
              </div>
            </div>
          ))
        ) : (
          <p className={s.empty}>No ha escrito al chat de la tienda. Para contactarlo, usa su correo o Discord.</p>
        )}
      </div>
    </section>
  );
}

function FollowList({ title, hint, items, value, onOpen }: { title: string; hint: string; items: Customer[]; value: (c: Customer) => string; onOpen: (id: string) => void }) {
  return (
    <div className={s.card}>
      <header className={s.sectionHead}><h3>{title}</h3><span className={s.muted}>{items.length}</span></header>
      <p className={s.muted}>{hint}</p>
      {items.length ? (
        <ul className={s.list}>
          {items.map((c) => (
            <li key={c.id}>
              <button type="button" className={s.rowBtn} onClick={() => onOpen(c.id)}><strong>{c.name}</strong><small className={s.muted}>{c.roblox[0] ? `@${c.roblox[0]}` : c.email}</small></button>
              <span>{value(c)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className={s.empty}>Nadie por ahora.</p>
      )}
    </div>
  );
}

export function ClientsTab({ data, finance, act }: { data: CrmData; finance: FinanceSettings; act: Act }) {
  const [q, setQ] = useState("");
  const [seg, setSeg] = useState<"" | Customer["segments"][number]>("");
  const [tag, setTag] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const tagsInUse = useMemo(() => [...new Set(data.customers.flatMap((c) => c.tags))].sort(), [data.customers]);
  const list = useMemo(() => {
    const n = q.trim().toLowerCase();
    return data.customers.filter(
      (c) =>
        (!seg || c.segments.includes(seg)) &&
        (!tag || c.tags.includes(tag)) &&
        (!n || c.name.toLowerCase().includes(n) || c.email.toLowerCase().includes(n) || c.roblox.some((r) => r.toLowerCase().includes(n)) || c.note.toLowerCase().includes(n)),
    );
  }, [data.customers, q, seg, tag]);
  const selected = data.customers.find((c) => c.id === open) ?? null;
  const t = data.totals;

  return (
    <div className={s.fin}>
      <div className={s.top}>
        <div>
          <h2 className={s.title}>Clientes</h2>
          <p className={s.muted}>{data.includeDemo ? "Modo demostración: incluye pedidos de prueba." : "Pedidos reales de la página y ventas por fuera."}</p>
        </div>
        <ExternalSaleForm finance={finance} act={act} />
      </div>

      <section className={`${s.card} ${s.kpis}`}>
        <div><p className={s.label}>Clientes</p><p className={s.mid}>{t.customers}</p></div>
        <div><p className={s.label}>Han comprado</p><p className={s.mid}>{t.buyers}</p></div>
        <div><p className={s.label}>Vuelven a comprar</p><p className={s.mid}>{t.repeat} <small className={s.muted}>({t.repeatRatePct} %)</small></p></div>
        <div><p className={s.label}>Ingresos (COP)</p><p className={s.mid}>{cop(t.revenueCop)}</p></div>
        <div><p className={s.label}>Ticket promedio</p><p className={s.mid}>{t.avgTicketCop ? cop(t.avgTicketCop) : "—"}</p></div>
      </section>

      {selected && <Detail key={selected.id + selected.noteUpdatedAt} c={selected} finance={finance} act={act} onClose={() => setOpen(null)} />}

      <section className={s.cols3}>
        <FollowList title="Pago pendiente" hint="Hicieron un pedido y no pagaron: escríbeles." items={data.follow.unpaid} value={(c) => `${c.unpaid + c.abandoned} pedido(s)`} onOpen={setOpen} />
        <FollowList title="Inactivos +30 días" hint="Ya compraron y no vuelven: ofréceles algo." items={data.follow.inactive} value={(c) => `hace ${c.daysSinceLast} d`} onOpen={setOpen} />
        <FollowList title="Mejores del mes" hint="Los que más compraron este mes." items={data.follow.topMonth} value={(c) => cop(c.spentThisMonthCop)} onOpen={setOpen} />
      </section>

      <section className={s.card}>
        <header className={s.sectionHead}>
          <h3>Todos los clientes <span className={s.muted}>({list.length})</span></h3>
          <div className={s.inline}>
            <input className={s.in} type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nombre, correo, Roblox o nota" aria-label="Buscar cliente" />
            <select className={s.in} value={seg} onChange={(e) => setSeg(e.target.value as typeof seg)} aria-label="Filtrar por grupo">
              <option value="">Todos</option>
              {Object.entries(SEGMENTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            {tagsInUse.length > 0 && (
              <select className={s.in} value={tag} onChange={(e) => setTag(e.target.value)} aria-label="Filtrar por etiqueta">
                <option value="">Cualquier etiqueta</option>
                {tagsInUse.map((x) => <option key={x}>{x}</option>)}
              </select>
            )}
          </div>
        </header>
        {list.length ? (
          <div className={s.tableWrap}>
            <table className={s.table}>
              <thead><tr><th>Cliente</th><th>Roblox</th><th>Nivel</th><th className={s.num}>Pedidos</th><th className={s.num}>Gastado</th><th>Última compra</th><th>Etiquetas</th></tr></thead>
              <tbody>
                {list.map((c) => (
                  <tr key={c.id} className={open === c.id ? s.sel : undefined}>
                    <td><button type="button" className={s.rowBtn} onClick={() => setOpen(c.id)}><span className={s.who}><Photo c={c} size={34} /><span><strong>{c.name}</strong>{c.plus && <span className={s.pill}>Plus</span>}<small className={s.muted}>{c.email || "Sin cuenta en la página"}</small></span></span></button></td>
                    <td>{c.roblox.slice(0, 2).join(", ") || <span className={s.muted}>—</span>}{c.roblox.length > 2 ? ` +${c.roblox.length - 2}` : ""}</td>
                    <td>{c.level}</td>
                    <td className={s.num}>{c.paidOrders}{c.unpaid ? <small className={s.neg}> · {c.unpaid} sin pagar</small> : null}</td>
                    <td className={s.num}>{cop(c.spentCop)}{other(c) ? <small className={s.muted}> + {other(c)}</small> : null}</td>
                    <td>{c.lastPurchaseAt ? when(c.lastPurchaseAt) : <span className={s.muted}>—</span>}</td>
                    <td>{c.tags.length ? <span className={s.chips}>{c.tags.map((x) => <span key={x} className={s.chipStatic}>{x}</span>)}</span> : <span className={s.muted}>—</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className={s.empty}>{data.customers.length ? "Nadie coincide con la búsqueda." : "Aún no hay clientes registrados."}</p>
        )}
      </section>
    </div>
  );
}
