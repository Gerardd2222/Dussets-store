import { pageUser } from "@/server/auth";
import { walletFor } from "@/server/account";
import { Money } from "@/components/ui/Money";

export const dynamic = "force-dynamic";

const KIND: Record<string, string> = { cashback: "Cashback", xp: "XP", balance_spend: "Saldo usado", refund_credit: "Devolución de saldo", adjustment: "Ajuste", reversal: "Reverso" };
const STATUS: Record<string, string> = { pending: "Pendiente", available: "Confirmado", void: "Anulado" };

export default async function WalletPage() {
  const w = await walletFor((await pageUser()).id);
  return (
    <>
      <header className="page__head">
        <h1>Billetera</h1>
        <p className="muted">Tu saldo es la suma de estos movimientos; nadie lo edita a mano. Cada moneda se lleva por separado.</p>
      </header>
      <div className="kpis">
        {(w.money.length ? w.money : [{ unit: "COP" as const, available: 0, pending: 0 }]).map((b) => (
          <div className="kpi" key={b.unit}>
            <small>Disponible ({b.unit})</small>
            <strong><Money minor={b.available} currency={b.unit as "COP"} /></strong>
            <small className="muted">Pendiente: <Money minor={b.pending} currency={b.unit as "COP"} /></small>
          </div>
        ))}
      </div>
      <section className="acsec">
        <h2>Movimientos</h2>
        {w.movements.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Fecha</th><th>Concepto</th><th>Pedido</th><th>Estado</th><th>Importe</th></tr></thead>
              <tbody>
                {w.movements.map((m) => (
                  <tr key={m.id}>
                    <td>{new Date(m.at).toLocaleDateString("es-CO")}</td>
                    <td>{KIND[m.kind] ?? m.kind}{m.note ? <small className="muted"> · {m.note}</small> : null}</td>
                    <td>{m.order ?? "—"}</td>
                    <td>{STATUS[m.status]}</td>
                    <td className={m.amount < 0 ? "neg" : ""}>{m.unit === "XP" ? `${m.amount} XP` : <Money minor={m.amount} currency={m.unit} />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="muted">Aún no hay movimientos. El cashback se acredita como pendiente al pagar y queda disponible cuando el pedido se entrega por completo.</p>
        )}
      </section>
    </>
  );
}
