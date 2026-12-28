import Link from "next/link";
import { ArrowRight, Coins, Crown, Gamepad2, Gift, Headphones, Package, Sparkles, Wallet, AlertTriangle, CheckCircle2, Clock } from "lucide-react";
import { pageUser } from "@/server/auth";
import { accountSummary } from "@/server/account";
import { OrderRow } from "@/components/account/OrderBits";
import { OutsidePurchases } from "@/components/account/OutsidePurchases";
import { Money } from "@/components/ui/Money";
import { LevelBadge } from "@/components/account/LevelBadge";
import { DiscordIcon, OpenSupportChat } from "@/components/account/SupportButtons";

export const dynamic = "force-dynamic";

const pct = (bps: number) => `${(bps / 100).toLocaleString("es-CO", { maximumFractionDigits: 2 })} %`;

export default async function AccountHome() {
  const user = await pageUser();
  const s = await accountSummary(user);
  const lvl = s.wallet.level;
  const cop = s.wallet.money.find((m) => m.unit === "COP");
  const mainSpent = s.stats.spent[0];
  const since = new Date(s.since).toLocaleDateString("es-CO", { month: "long", year: "numeric" });
  const name = user.username ?? s.email.split("@")[0] ?? "cliente";

  return (
    <>
      {/* Tarjeta principal: quién eres, tu nivel y cuánto falta para el siguiente */}
      <section className="acc-hero">
        <div className="acc-hero__who">
          <span className="acc-hero__avatar" aria-hidden="true">{name.charAt(0).toUpperCase()}</span>
          <div>
            <h1>Hola, @{name}</h1>
            <p className="muted">Cliente desde {since}{s.member && <> · <span className="chip-plus"><Crown size={13} aria-hidden="true" /> Plus</span></>}</p>
          </div>
        </div>
        <div className="acc-hero__level">
          <LevelBadge name={lvl.name} size={76} />
          <div className="acc-hero__lvltext">
            <small className="muted">Tu nivel</small>
            <strong>{lvl.name}</strong>
            <span className="muted">{lvl.bonusBps ? `+${pct(lvl.bonusBps)} de saldo en cada compra` : "Aún sin beneficio"}</span>
          </div>
        </div>
        <div className="acc-hero__progress">
          <div className="acc-hero__progress-top">
            <span>{lvl.completed} {lvl.completed === 1 ? "pedido completado" : "pedidos completados"}</span>
            <span className="muted">{lvl.next ? `${lvl.ordersToNext} más para ${lvl.next} (+${pct(lvl.nextBonusBps ?? 0)})` : "Nivel máximo"}</span>
          </div>
          <div className="bar" role="progressbar" aria-valuenow={Math.round(lvl.progress * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Progreso al siguiente nivel"><span style={{ width: `${Math.round(lvl.progress * 100)}%` }} /></div>
        </div>
      </section>

      {s.toPay && (
        <Link href="/cuenta/pedidos" className="acc-alert">
          <Clock size={18} aria-hidden="true" />
          <span><strong>Te falta pagar {s.toPay.code}</strong> · <Money minor={s.toPay.accepted.totalMinor} currency={s.toPay.currency} /></span>
          <span className="acc-alert__cta">Completar pago <ArrowRight size={15} aria-hidden="true" /></span>
        </Link>
      )}

      <div className="acc-kpis">
        <div className="acc-kpi"><Package size={18} aria-hidden="true" /><small>Pedidos</small><strong>{s.totals.orders}</strong></div>
        <div className="acc-kpi"><CheckCircle2 size={18} aria-hidden="true" /><small>Completados</small><strong>{s.totals.delivered}</strong></div>
        <div className={`acc-kpi ${s.totals.awaitingPayment ? "acc-kpi--warn" : ""}`}><Clock size={18} aria-hidden="true" /><small>Pago pendiente</small><strong>{s.totals.awaitingPayment}</strong></div>
        <div className={`acc-kpi ${s.totals.requiresAction ? "acc-kpi--warn" : ""}`}><AlertTriangle size={18} aria-hidden="true" /><small>Requieren acción</small><strong>{s.totals.requiresAction}</strong></div>
        <div className="acc-kpi"><Coins size={18} aria-hidden="true" /><small>Robux recibidos</small><strong>{s.stats.robux.toLocaleString("es-CO")}</strong></div>
        <div className="acc-kpi"><Gamepad2 size={18} aria-hidden="true" /><small>Ítems recibidos</small><strong>{s.stats.items}</strong>{s.stats.favoriteGame && <small className="muted">Favorito: {s.stats.favoriteGame.name}</small>}</div>
        <div className="acc-kpi"><Wallet size={18} aria-hidden="true" /><small>Saldo disponible</small><strong><Money minor={cop?.available ?? 0} currency="COP" /></strong><small className="muted">Pendiente: <Money minor={cop?.pending ?? 0} currency="COP" /></small></div>
        <div className="acc-kpi"><Sparkles size={18} aria-hidden="true" /><small>Total comprado</small><strong>{mainSpent ? <Money minor={mainSpent.minor} currency={mainSpent.currency} /> : "—"}</strong>{s.stats.spent.length > 1 && <small className="muted">y en {s.stats.spent.length - 1} moneda{s.stats.spent.length > 2 ? "s" : ""} más</small>}</div>
      </div>

      <section className="acsec">
        <div className="acsec__head"><h2>Accesos rápidos</h2></div>
        <div className="acc-quick">
          <Link href="/robux" className="acc-q"><span className="acc-q__ic"><Coins size={20} aria-hidden="true" /></span><strong>Comprar Robux</strong><small className="muted">Gamepass o Grupo</small></Link>
          <Link href="/juegos" className="acc-q"><span className="acc-q__ic"><Gamepad2 size={20} aria-hidden="true" /></span><strong>Ítems de juegos</strong><small className="muted">Frutas, pases y boosts</small></Link>
          <Link href="/cuenta/referidos" className="acc-q"><span className="acc-q__ic"><Gift size={20} aria-hidden="true" /></span><strong>Invita amigos</strong><small className="muted">{s.referral.code ? `Tu código: ${s.referral.code}` : "Crea tu código"}{s.referral.invited ? ` · ${s.referral.invited} invitados` : ""}</small></Link>
          {!s.member && <Link href="/plus" className="acc-q"><span className="acc-q__ic"><Crown size={20} aria-hidden="true" /></span><strong>Dussets Plus</strong><small className="muted">Precio rebajado y más saldo</small></Link>}
          <OpenSupportChat className="acc-q"><span className="acc-q__ic"><Headphones size={20} aria-hidden="true" /></span><strong>Hablar con soporte</strong><small className="muted">Una persona real · 24/7</small></OpenSupportChat>
          {s.community.discordUrl && <a href={s.community.discordUrl} target="_blank" rel="noopener noreferrer" className="acc-q acc-q--discord"><span className="acc-q__ic"><DiscordIcon size={20} /></span><strong>Únete al Discord</strong><small className="muted">Sorteos, novedades y ayuda</small></a>}
        </div>
      </section>

      <section className="acsec">
        <div className="acsec__head"><h2>Niveles</h2><Link href="/cuenta/beneficios" className="link">Cómo funcionan</Link></div>
        <ol className="lvl-path">
          {s.levels.map((l) => {
            const state = l.name === lvl.name ? "now" : l.minOrders <= lvl.completed ? "past" : "next";
            return (
              <li key={l.name} className={`lvl-step lvl-step--${state}`} aria-current={state === "now" ? "step" : undefined}>
                <LevelBadge name={l.name} size={48} locked={state === "next"} />
                <strong>{l.name}</strong>
                <small className="muted">{l.minOrders ? `${l.minOrders} pedidos` : "Inicio"}</small>
                <span className="lvl-step__perk">{l.cashbackBonusBps ? `+${pct(l.cashbackBonusBps)}` : "Sin beneficio"}</span>
              </li>
            );
          })}
        </ol>
      </section>

      <section className="acsec">
        <div className="acsec__head"><h2>Pedidos recientes</h2><Link href="/cuenta/pedidos" className="link">Ver todos</Link></div>
        {s.recent.length ? <div className="orows">{s.recent.map((o) => <OrderRow key={o.code} o={o} />)}</div> : !s.outside.length && (
          <div className="empty-state empty-state--left"><strong>Aún no tienes pedidos.</strong><p className="muted">Con tu tercer pedido completado subes a Plata y empiezas a recibir saldo extra.</p><div className="btn-row"><Link href="/juegos" className="btn btn--secondary">Ver juegos</Link><Link href="/robux" className="btn btn--primary">Comprar Robux</Link></div></div>
        )}
        <OutsidePurchases items={s.outside} />
      </section>
    </>
  );
}
