import { pageUser } from "@/server/auth";
import { walletFor } from "@/server/account";
import { LevelBadge } from "@/components/account/LevelBadge";

export const dynamic = "force-dynamic";

const pct = (bps: number) => `${(bps / 100).toLocaleString("es-CO", { maximumFractionDigits: 2 })} %`;

export default async function BenefitsPage() {
  const w = await walletFor((await pageUser()).id);
  const lvl = w.level;
  const progress = Math.round(lvl.progress * 100);
  return (
    <>
      <header className="page__head">
        <h1>Beneficios</h1>
        {w.rules.demo && <p className="notice notice--demo">Valores de demostración: Dussets puede ajustar el cashback y los niveles antes de lanzar.</p>}
      </header>
      <section className="card level">
        <div className="level__top">
          <div className="level__now"><LevelBadge name={lvl.name} size={64} /><div><small className="muted">Tu nivel</small><strong>{lvl.name}</strong></div></div>
          <div><small className="muted">Pedidos completados</small><strong>{lvl.completed}</strong></div>
        </div>
        <div className="bar" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} aria-label="Progreso al siguiente nivel"><span style={{ width: `${progress}%` }} /></div>
        <p className="muted">{lvl.next ? `Te faltan ${lvl.ordersToNext} ${lvl.ordersToNext === 1 ? "pedido" : "pedidos"} para ${lvl.next}.` : "Llegaste al nivel máximo."}</p>
      </section>
      <section className="acsec">
        <h2>Cómo funciona</h2>
        <ul className="rules">
          <li>Subes de nivel con cada pedido completado (pagado y entregado). Los pedidos reembolsados o cancelados no cuentan.</li>
          <li>Cada nivel da un saldo extra pequeño sobre lo que pagas con dinero. Solo vale el beneficio de tu nivel actual: no se suma con los anteriores, y Bronce no da beneficio.</li>
          <li>Cashback base: {pct(w.rules.cashbackBps)}{lvl.bonusBps ? `, +${pct(lvl.bonusBps)} por tu nivel ${lvl.name}` : ""}. Queda pendiente al pagar y se confirma cuando todo se entrega.</li>
          <li>Si un pedido se reembolsa, su saldo se revierte con un movimiento visible en tu billetera.</li>
        </ul>
        <div className="lvl-table">
          {w.rules.levels.map((l) => (
            <div key={l.name} className={`lvl-row${l.name === lvl.name ? " lvl-row--now" : ""}`}>
              <LevelBadge name={l.name} size={40} locked={l.minOrders > lvl.completed} />
              <strong>{l.name}</strong>
              <span className="muted">{l.minOrders ? `Desde ${l.minOrders} pedidos` : "Al crear tu cuenta"}</span>
              <span className="lvl-row__perk">{l.cashbackBonusBps ? `+${pct(l.cashbackBonusBps)} de saldo` : "Sin beneficio"}</span>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
