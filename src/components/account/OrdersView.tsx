"use client";

import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { ArrowRight, CreditCard, Crown, Loader2, Package, Search, Trash2 } from "lucide-react";
import { apiFetch, useStore } from "@/features/store/StoreProvider";
import { Money } from "@/components/ui/Money";
import { RobuxIcon } from "@/components/ui/RobuxIcon";
import { StatusBadge, nextAction } from "./OrderBits";
import type { PublicOrderV2 } from "@/server/checkout";

const PAYABLE = new Set(["awaiting_payment", "payment_failed", "payment_expired"]);
const DAY = 86_400_000;
type Kind = "all" | "robux" | "item" | "membership";
type State = "all" | "pay" | "progress" | "done" | "closed";
type Range = "all" | "7" | "30";

const stateOf = (o: PublicOrderV2): State =>
  PAYABLE.has(o.status) && !o.transferInReview ? "pay" : o.status === "delivered" ? "done" : o.status === "cancelled" || o.status === "refunded" ? "closed" : "progress";

function Thumb({ o }: { o: PublicOrderV2 }) {
  const l = o.lines[0];
  if (l?.kind === "robux") return <span className="othumb othumb--rbx" aria-hidden="true"><RobuxIcon size={20} /></span>;
  if (l?.kind === "membership") return <span className="othumb othumb--rbx" aria-hidden="true"><Crown size={18} /></span>;
  if (l?.image) return <Image className="othumb" src={l.image} alt="" width={44} height={44} />;
  return <span className="othumb" aria-hidden="true"><Package size={18} /></span>;
}

const title = (o: PublicOrderV2) => (o.lines.length === 1 ? o.lines[0]!.name : `${o.lines[0]!.name} y ${o.lines.length - 1} más`);
const fmt = (iso: string) => new Date(iso).toLocaleString("es-CO", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export function OrdersView({ initial }: { initial: PublicOrderV2[] }) {
  const router = useRouter();
  const { toast } = useStore();
  const [orders, setOrders] = useState(initial);
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<Kind>("all");
  const [state, setState] = useState<State>("all");
  const [range, setRange] = useState<Range>("all");
  const [busy, setBusy] = useState<string | null>(null);

  const toPay = orders.filter((o) => PAYABLE.has(o.status) && !o.transferInReview && Date.now() - Date.parse(o.createdAt) < DAY);
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return orders.filter(
      (o) =>
        (kind === "all" || o.lines.some((l) => l.kind === kind)) &&
        (state === "all" || stateOf(o) === state) &&
        (range === "all" || Date.now() - Date.parse(o.createdAt) < Number(range) * DAY) &&
        (!needle || o.code.toLowerCase().includes(needle) || o.lines.some((l) => l.name.toLowerCase().includes(needle) || l.recipient.username.toLowerCase().includes(needle))),
    );
  }, [orders, q, kind, state, range]);

  const pay = async (code: string) => {
    setBusy(code);
    try {
      const d = await apiFetch<{ redirectUrl: string }>(`/api/orders/${code}/pay`, {});
      router.push(d.redirectUrl);
    } catch (e) {
      toast((e as Error).message);
      setBusy(null);
    }
  };
  const cancel = async (code: string) => {
    if (!window.confirm(`¿Cancelar el pedido ${code}? No se cobra nada y desaparece de lo pendiente.`)) return;
    setBusy(code);
    try {
      await apiFetch(`/api/orders/${code}/cancel`, {});
      setOrders((list) => list.map((o) => (o.code === code ? { ...o, status: "cancelled" as const } : o)));
      toast(`Pedido ${code} cancelado`);
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const Actions = ({ o }: { o: PublicOrderV2 }) =>
    PAYABLE.has(o.status) && !o.transferInReview && Date.now() - Date.parse(o.createdAt) < DAY ? (
      <span className="oact">
        <button type="button" className="icon-btn icon-btn--sm" aria-label={`Cancelar ${o.code}`} title="Cancelar pedido" disabled={busy === o.code} onClick={() => cancel(o.code)}><Trash2 size={15} /></button>
        <button type="button" className="btn btn--primary btn--sm" disabled={busy === o.code} onClick={() => pay(o.code)}>
          {busy === o.code ? <Loader2 size={14} className="spin" aria-hidden="true" /> : <CreditCard size={14} aria-hidden="true" />} Pagar
        </button>
      </span>
    ) : (
      <Link href={`/cuenta/pedidos/${o.code}`} className="btn btn--secondary btn--sm">Ver <ArrowRight size={14} aria-hidden="true" /></Link>
    );

  if (!orders.length) {
    return (
      <div className="empty-state empty-state--left">
        <strong>Aún no tienes pedidos.</strong>
        <div className="btn-row"><Link href="/juegos" className="btn btn--secondary">Ver juegos</Link><Link href="/robux" className="btn btn--primary">Comprar Robux</Link></div>
      </div>
    );
  }

  return (
    <div className="ov">
      {toPay.length > 0 && (
        <section className="topay">
          <header><h2><CreditCard size={18} aria-hidden="true" /> Por pagar</h2><span className="tag">{toPay.length} {toPay.length === 1 ? "pedido" : "pedidos"}</span></header>
          <ul>
            {toPay.map((o) => (
              <li key={o.code}>
                <Thumb o={o} />
                <span className="topay__main"><strong>{title(o)}</strong><small className="muted">{o.code} · para @{o.lines[0]?.recipient.username} · {fmt(o.createdAt)}</small></span>
                <strong className="topay__amt"><Money minor={o.accepted.totalMinor} currency={o.currency} /></strong>
                <Actions o={o} />
              </li>
            ))}
          </ul>
          <p className="muted topay__note">Un pedido sin pagar no se cobra. Puedes pagarlo durante 24 horas o cancelarlo.</p>
        </section>
      )}

      <div className="ov__bar">
        <label className="field-search field-search--sm">
          <Search size={16} aria-hidden="true" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por pedido, producto o usuario" aria-label="Buscar pedido" />
        </label>
        <select className="select-sm" value={kind} onChange={(e) => setKind(e.target.value as Kind)} aria-label="Tipo">
          <option value="all">Todos los tipos</option><option value="robux">Robux</option><option value="item">Ítems de juegos</option><option value="membership">Membresía</option>
        </select>
        <select className="select-sm" value={state} onChange={(e) => setState(e.target.value as State)} aria-label="Estado">
          <option value="all">Cualquier estado</option><option value="pay">Por pagar</option><option value="progress">En proceso</option><option value="done">Entregados</option><option value="closed">Cancelados o reembolsados</option>
        </select>
        <select className="select-sm" value={range} onChange={(e) => setRange(e.target.value as Range)} aria-label="Fecha">
          <option value="all">Cualquier fecha</option><option value="7">Últimos 7 días</option><option value="30">Últimos 30 días</option>
        </select>
      </div>

      {shown.length ? (
        <div className="otable" role="table" aria-label="Tus pedidos">
          <div className="otable__head" role="row"><span role="columnheader">Pedido</span><span role="columnheader">Estado</span><span role="columnheader">Fecha</span><span role="columnheader">Total</span><span role="columnheader" className="visually-hidden">Acciones</span></div>
          {shown.map((o) => (
            <div key={o.code} className="otable__row" role="row">
              <Link href={`/cuenta/pedidos/${o.code}`} className="otable__prod" role="cell">
                <Thumb o={o} />
                <span><strong>{title(o)}</strong><small className="muted">{o.code} · {nextAction(o)}</small></span>
              </Link>
              <span role="cell"><StatusBadge status={o.status} review={o.transferInReview} /></span>
              <span role="cell" className="muted otable__date">{fmt(o.createdAt)}</span>
              <strong role="cell" className="otable__total"><Money minor={o.accepted.totalMinor} currency={o.currency} /></strong>
              <span role="cell" className="otable__act"><Actions o={o} /></span>
            </div>
          ))}
        </div>
      ) : (
        <p className="muted">Ningún pedido coincide con los filtros.</p>
      )}
    </div>
  );
}
