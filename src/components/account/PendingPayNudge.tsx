"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowRight, Clock, Loader2, X } from "lucide-react";
import { apiFetch, useStore } from "@/features/store/StoreProvider";
import { Money } from "@/components/ui/Money";
import { RobuxIcon } from "@/components/ui/RobuxIcon";
import type { PublicOrderV2 } from "@/server/checkout";

const KEY = "ds_nudge_dismissed";
const HIDE_ON = ["/checkout", "/pago", "/cuenta/pedidos", "/entrar", "/admin", "/soporte"];

/**
 * Recordatorio discreto de un pedido sin pagar (el más reciente de las últimas 24 h). Se puede cerrar;
 * no vuelve a salir para ese pedido. No aparece mientras la persona ya está pagando o viendo sus pedidos.
 */
export function PendingPayNudge() {
  const { user, toast } = useStore();
  const pathname = usePathname();
  const router = useRouter();
  const [order, setOrder] = useState<PublicOrderV2 | null>(null);
  const [busy, setBusy] = useState(false);
  const hidden = pathname === "/cuenta" || HIDE_ON.some((p) => pathname.startsWith(p)); // el Resumen ya muestra el aviso

  useEffect(() => {
    if (!user || hidden) return setOrder(null);
    let dismissed: string[] = [];
    try {
      dismissed = JSON.parse(sessionStorage.getItem(KEY) ?? "[]");
    } catch {}
    apiFetch<{ items: PublicOrderV2[] }>("/api/orders")
      .then((d) => {
        const o = d.items
          .filter((x) => x.status === "awaiting_payment" && !x.transferInReview && Date.now() - Date.parse(x.createdAt) < 86_400_000 && !dismissed.includes(x.code))
          .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0];
        setOrder(o ?? null);
      })
      .catch(() => setOrder(null));
  }, [user, pathname, hidden]);

  if (!order || hidden) return null;
  const close = () => {
    try {
      const list = JSON.parse(sessionStorage.getItem(KEY) ?? "[]");
      sessionStorage.setItem(KEY, JSON.stringify([...list, order.code].slice(-20)));
    } catch {}
    setOrder(null);
  };
  const l = order.lines[0];

  return (
    <aside className="nudge" role="status" aria-label="Pedido pendiente de pago">
      <button type="button" className="nudge__x" aria-label="Cerrar aviso" onClick={close}><X size={15} /></button>
      <div className="nudge__head">
        <span className="nudge__ico" aria-hidden="true">{l?.kind === "robux" ? <RobuxIcon size={18} /> : <Clock size={17} />}</span>
        <div><strong>Te falta pagar</strong><small>{order.lines.length === 1 ? l?.name : `${order.lines.length} productos`} · {order.code}</small></div>
      </div>
      <div className="nudge__amt"><Money minor={order.accepted.totalMinor} currency={order.currency} /></div>
      <button
        type="button"
        className="btn btn--primary btn--block"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            const d = await apiFetch<{ redirectUrl: string }>(`/api/orders/${order.code}/pay`, {});
            router.push(d.redirectUrl);
          } catch (e) {
            toast((e as Error).message);
            setBusy(false);
          }
        }}
      >
        {busy ? <Loader2 size={15} className="spin" aria-hidden="true" /> : null} Completar pago <ArrowRight size={16} aria-hidden="true" />
      </button>
    </aside>
  );
}
