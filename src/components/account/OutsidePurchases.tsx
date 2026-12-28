import { Package } from "lucide-react";
import { Money } from "@/components/ui/Money";
import { RobuxIcon } from "@/components/ui/RobuxIcon";
import { StatusBadge } from "./OrderBits";
import type { OutsidePurchase } from "@/server/account";

const day = (iso: string) => new Date(iso).toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric", timeZone: "America/Bogota" });

/** Compras hechas por Instagram, WhatsApp o Discord que el equipo unió a esta cuenta. No tienen página de detalle. */
export function OutsidePurchases({ items }: { items: OutsidePurchase[] }) {
  if (!items.length) return null;
  return (
    <div className="otable" role="table" aria-label="Compras por fuera de la página" style={{ marginTop: 16 }}>
      {items.map((x) => (
        <div key={x.id} className="otable__row" role="row">
          <span className="otable__prod" role="cell">
            <span className={`othumb ${x.robux ? "othumb--rbx" : ""}`} aria-hidden="true">{x.robux ? <RobuxIcon size={20} /> : <Package size={18} />}</span>
            <span><strong>{x.what}</strong><small className="muted">Comprado por fuera de la página · para @{x.recipient}</small></span>
          </span>
          <span role="cell"><StatusBadge status="delivered" /></span>
          <span role="cell" className="muted otable__date">{day(x.at)}</span>
          <strong role="cell" className="otable__total"><Money minor={x.cop} currency="COP" /></strong>
          <span role="cell" className="otable__act muted">{x.method}</span>
        </div>
      ))}
    </div>
  );
}
