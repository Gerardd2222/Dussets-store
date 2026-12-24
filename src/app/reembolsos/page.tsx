import type { Metadata } from "next";
import Link from "next/link";
import { legalInfo, LEGAL_UPDATED } from "@/server/legal";

export const metadata: Metadata = { title: "Política de reembolsos", description: "Cuándo te devolvemos el dinero, cómo y en cuánto tiempo." };

export default function Refunds() {
  const l = legalInfo();
  return (
    <div className="page legal-page">
      <div className="wrap">
        <div className="page__head">
          <span className="eyebrow">Legal</span>
          <h1>Política de reembolsos y cancelaciones</h1>
          <p>Última actualización: {LEGAL_UPDATED}.</p>
        </div>
        <article>
          <h2>Te devolvemos el dinero cuando</h2>
          <ul>
            <li>No podemos entregar tu pedido (por ejemplo, el ítem dejó de venderse o Roblox no permite la entrega).</li>
            <li>Pagaste dos veces el mismo pedido.</li>
            <li>Te retractas dentro de los 5 días hábiles siguientes al pago y la entrega todavía no ha comenzado.</li>
            <li>Hubo un error de nuestra parte en el precio o en lo entregado.</li>
          </ul>

          <h2>No aplica cuando</h2>
          <ul>
            <li>El pedido ya se entregó correctamente a la cuenta de Roblox que indicaste.</li>
            <li>Roblox muestra los Robux como «pendientes»: es normal y se liberan solos.</li>
          </ul>
          <p>Si un pase de Gamepass tiene el precio mal configurado, no pierdes el dinero: te ayudamos a corregirlo y entregamos sin cobrarte otra vez.</p>

          <h2>Cómo se devuelve</h2>
          <ul>
            <li><strong>Pagos con pasarela</strong> (tarjeta, transferencia bancaria o efectivo con dLocal Go): al mismo medio de pago. Según tu banco puede tardar de unos días a algunas semanas en verse.</li>
            <li><strong>Transferencia directa:</strong> a la misma cuenta desde la que transferiste, en máximo 5 días hábiles.</li>
            <li><strong>Saldo de la tienda:</strong> vuelve a tu billetera al instante.</li>
          </ul>
          <p>Al reembolsar un pedido se revierten el saldo extra (cashback), la XP y las comisiones de referidos que generó. Te avisamos por correo cuando el reembolso esté hecho.</p>

          <h2>Cómo pedirlo</h2>
          <p>Escríbenos por el <Link href="/soporte" className="link">chat de soporte</Link> o a {l.email} con el código del pedido (DS-…). Lo revisa una persona con el historial del pedido; escribir no aprueba el reembolso por sí solo. Respondemos en máximo 15 días hábiles.</p>

          <h2>Contracargos</h2>
          <p>Si desconoces un cobro, escríbenos primero: lo resolvemos más rápido que un contracargo con tu banco. Los contracargos sobre pedidos entregados se responden con las pruebas de la compra y de la entrega: comprobante firmado, fechas, cuenta de Roblox que recibió y fotos.</p>
        </article>
      </div>
    </div>
  );
}
