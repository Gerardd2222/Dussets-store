import Link from "next/link";
import { ArrowRight, BadgePercent, Crown, Gift, Wallet } from "lucide-react";
import { Money } from "@/components/ui/Money";
import { membershipPricesIn, type MembershipRules, type ReferralRules } from "@/server/domain/perks";
import type { CurrencyCode } from "@/server/domain/money";

const pct = (bps: number) => `${(bps / 100).toLocaleString("es-CO")} %`;

/** Portada: referidos y membresía. Las cifras salen de la configuración, no están escritas a mano. */
export function PerksBanner({ referral, membership, currency = "COP" }: { referral: ReferralRules; membership: MembershipRules; currency?: CurrencyCode }) {
  // Precio del primer mes en la moneda del visitante; si esa moneda no tiene precio, en COP.
  const own = membershipPricesIn(membership, currency);
  const shown = own ? currency : "COP";
  const firstMonth = (own ?? membershipPricesIn(membership, "COP")!).firstMonthMinor;
  return (
    <section className="perks" aria-label="Referidos y membresía">
      <div className="wrap perks__grid">
        {referral.enabled && (
          <Link href="/cuenta/referidos" className="perk perk--ref">
            <span className="pill"><Gift size={14} aria-hidden="true" /> Referidos</span>
            <h2>Invita amigos, <span>gana saldo.</span></h2>
            <p>Tu amigo paga {pct(referral.friendDiscountBps)} menos en su primera compra y tú recibes el {pct(referral.commissionBps)} de lo que compre, para tus próximos Robux.</p>
            <span className="perk__cta">Crear mi código <ArrowRight size={16} aria-hidden="true" /></span>
            <div className="perk__art" aria-hidden="true">
              <div className="refcard refcard--mini"><span className="refcard__brand">DUSSETS · CÓDIGO DE AMIGO</span><span className="refcard__chip" /><strong className="refcard__code">TUCODIGO</strong><span className="refcard__foot"><span><Wallet size={11} /> +{pct(referral.commissionBps)} para ti</span></span></div>
            </div>
          </Link>
        )}
        {membership.enabled && (
          <Link href="/plus" className="perk perk--plus">
            <span className="pill"><Crown size={14} aria-hidden="true" /> {membership.name}</span>
            <h2>Paga menos por tus Robux <span><BadgePercent size={26} aria-hidden="true" /> Plus</span></h2>
            <p>Precio rebajado desde {membership.wholesaleFromRobux.toLocaleString("es-CO")} Robux, +{pct(membership.cashbackBonusBps)} de saldo en cada compra, {pct(membership.welcomeDiscountBps)} de bienvenida y prioridad en entregas.</p>
            <span className="perk__price">Primer mes <strong><Money minor={firstMonth} currency={shown} /></strong></span>
            <span className="perk__cta">Ver la membresía <ArrowRight size={16} aria-hidden="true" /></span>
          </Link>
        )}
      </div>
    </section>
  );
}
