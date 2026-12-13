import { pageUser } from "@/server/auth";
import { walletFor } from "@/server/account";

export const dynamic = "force-dynamic";

export default async function BenefitsPage() {
  const w = await walletFor((await pageUser()).id);
  const pct = Math.round(w.level.progress * 100);
  return (
    <>
      <header className="page__head">
        <h1>Beneficios</h1>
        {w.rules.demo && <p className="notice notice--demo">Valores de demostración: Dussets definirá sus reglas de cashback y niveles antes de lanzar.</p>}
      </header>
      <section className="card level">
        <div className="level__top">
          <div><small className="muted">Tu nivel</small><strong>{w.level.name}</strong></div>
          <div><small className="muted">XP</small><strong>{w.xp.available}</strong>{w.xp.pending ? <small className="muted"> (+{w.xp.pending} pendientes)</small> : null}</div>
        </div>
        <div className="bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Progreso al siguiente nivel"><span style={{ width: `${pct}%` }} /></div>
        <p className="muted">{w.level.next ? `${w.level.nextAt! - w.xp.available} XP para ${w.level.next}` : "Nivel máximo"}</p>
      </section>
      <section className="acsec">
        <h2>Cómo funciona</h2>
        <ul className="rules">
          <li>Cashback: {w.rules.cashbackBps / 100}% de lo que pagas con dinero (no del saldo usado){w.level.bonusBps ? `, +${w.level.bonusBps / 100}% por tu nivel` : ""}.</li>
          <li>XP: {w.rules.xpPerMajorUnits.xp} por cada {w.rules.xpPerMajorUnits.unitMinor.toLocaleString("es-CO")} pagados.</li>
          <li>Ambos se otorgan una sola vez por pedido: quedan pendientes al pagar y se confirman cuando todo se entrega.</li>
          <li>Si un pedido se reembolsa, sus beneficios se revierten con un movimiento visible en tu billetera.</li>
        </ul>
        <table className="table">
          <thead><tr><th>Nivel</th><th>Desde</th><th>Cashback extra</th></tr></thead>
          <tbody>{w.rules.levels.map((l) => <tr key={l.name}><td>{l.name}</td><td>{l.minXp} XP</td><td>{l.cashbackBonusBps / 100}%</td></tr>)}</tbody>
        </table>
      </section>
    </>
  );
}
