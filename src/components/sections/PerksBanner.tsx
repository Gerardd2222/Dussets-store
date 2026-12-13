import Link from "next/link";
import { ArrowRight, BadgePercent, Crown, Gift, Wallet } from "lucide-react";
import { Money } from "@/components/ui/Money";
import type { MembershipRules, ReferralRules } from "@/server/domain/perks";

const pct = (bps: number) => `${(bps / 100).toLocaleString("es-CO")} %`;

/** Portada: referidos y membresía. Las cifras salen de la configuración, no están escritas a mano. */
export function PerksBanner({ referral, membership }: { referral: ReferralRules; membership: MembershipRules }) {
  return (
    <section className="perks" aria-label="Referidos y membresía">
      <div className="wrap perks__grid">
        {referral.enabled && (
          <Link href="/cuenta/referidos" className="perk perk--ref">
            <span className="pill"><Gift size={14} aria-hidden="true" /> Referidos</span>
            <h2>Tus amigos compran. <span>Tú ganas el {pct(referral.commissionBps)}.</span></h2>
            <p>Comparte tu código: tu amigo ahorra {pct(referral.friendDiscountBps)} en su primera compra y tú recibes el {pct(referral.commissionBps)} de lo que compre como saldo.</p>
            <span className="perk__cta">Crear mi código <ArrowRight size={16} aria-hidden="true" /></span>
            <div className="perk__art" aria-hidden="true">
              <div className="perk__bal"><small><Wallet size={12} /> Tu saldo</small><strong>+2.000 COP</strong><span>Ejemplo: tu amigo compra 40.000 COP</span></div>
              {["#f59e0b", "#06b6d4", "#8b5cf6", "#ec4899"].map((c, n) => <span key={n} className={`ref__dot ref__dot--${n}`} style={{ background: `radial-gradient(circle at 35% 30%, #fff8, ${c})` }} />)}
            </div>
          </Link>
        )}
        {membership.enabled && (
          <Link href="/plus" className="perk perk--plus">
            <span className="pill"><Crown size={14} aria-hidden="true" /> {membership.name}</span>
            <h2>Compra más, <span><BadgePercent size={30} aria-hidden="true" /> gana más</span></h2>
            <p>+{pct(membership.cashbackBonusBps)} de cashback, cupón de bienvenida de {pct(membership.welcomeDiscountBps)} y prioridad en entregas.</p>
            <span className="perk__price">Primer mes <strong><Money minor={membership.firstMonthMinor} currency="COP" /></strong></span>
            <span className="perk__cta">Ver la membresía <ArrowRight size={16} aria-hidden="true" /></span>
          </Link>
        )}
      </div>
    </section>
  );
}
