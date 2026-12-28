import type { Metadata } from "next";
import Link from "next/link";
import { legalInfo, LEGAL_UPDATED } from "@/server/legal";
import { commerceEnabled } from "@/server/errors";

export const metadata: Metadata = { title: "Términos y condiciones", description: "Condiciones de compra, precios, pagos, entregas, cancelaciones y reclamos en Dussets Store." };

export default function Terms() {
  const l = legalInfo();
  const live = commerceEnabled();
  return (
    <div className="page legal-page">
      <div className="wrap">
        <div className="page__head">
          <span className="eyebrow">Legal</span>
          <h1>Términos y condiciones</h1>
          <p>Última actualización: {LEGAL_UPDATED}.</p>
        </div>
        <article>
          <h2>1. Quién vende</h2>
          <p>Dussets Store es operada por {l.name}, identificado con {l.id}, con domicilio en {l.city}. Contacto: {l.email}{l.phone ? ` · ${l.phone}` : ""}. Soporte: <Link href="/soporte" className="link">página de soporte</Link>.</p>
          <p>Dussets Store es una tienda independiente. No está afiliada, asociada ni respaldada por Roblox Corporation. Roblox y Robux son marcas de Roblox Corporation.</p>
          {!live && <p><strong>Versión de demostración:</strong> hoy los pedidos y pagos son simulados. No se cobra dinero y no se entregan Robux.</p>}

          <h2>2. Reglas de Roblox</h2>
          <p>Los Robux y los ítems de juegos están sujetos a los Términos de uso de Roblox y de cada juego, que pueden cambiar en cualquier momento. Léelos antes de comprar. Nunca pedimos tu contraseña de Roblox, códigos de verificación ni cookies de sesión: solo tu nombre de usuario.</p>

          <h2>3. Cuenta y edad</h2>
          <p>Para comprar necesitas un correo que controles; crear una cuenta es opcional. Debes ser mayor de 18 años o comprar con autorización y acompañamiento de tu padre, madre o representante legal. Eres responsable de mantener segura tu contraseña.</p>

          <h2>4. Precios, moneda y cargos</h2>
          <ul>
            <li>Ves el precio en la moneda que elijas antes de pagar. El <strong>total final</strong> (productos, descuentos, saldo usado y cualquier cargo del método de pago) se muestra antes de confirmar.</li>
            <li>Cobramos en la moneda que aparece en el resumen. Si tu banco o tarjeta es de otro país, tu banco puede aplicar su propia conversión o comisión, que no controlamos.</li>
            <li>Los precios pueden cambiar; el que vale es el que aceptaste al confirmar el pedido.</li>
          </ul>

          <h2>5. Pagos</h2>
          <p>Si pagas con tarjeta, PSE u otro medio de una pasarela, cuando estén disponibles, el pago lo procesa esa pasarela: nosotros no vemos los datos de tu tarjeta. Un pedido se marca como pagado solo cuando la pasarela nos lo confirma (o, en la transferencia directa, cuando verificamos el ingreso en nuestra cuenta). Un pedido sin pagar vence sin cobro.</p>
          <p>Con algunos medios, como la tarjeta, te pedimos firmar un comprobante antes de pagar y aplicamos un límite a las primeras compras. Es para confirmar que quien compra es el titular o tiene su permiso.</p>

          <h2>6. Entrega</h2>
          <ul>
            <li><strong>Robux por Gamepass:</strong> compramos tu pase después de confirmar el pago. Roblox muestra esos Robux como pendientes alrededor de 5 días antes de que puedas usarlos.</li>
            <li><strong>Robux por Grupo:</strong> solo se puede comprar con una cuenta que lleve al menos 14 días en el grupo de Dussets, porque Roblox no permite enviar Robux antes.</li>
            <li><strong>Ítems de juegos:</strong> se entregan dentro del juego. Cada producto indica si necesitas estar conectado.</li>
          </ul>
          <p>Pedidos de valor alto pueden pasar por una revisión de seguridad antes de entregarse. El estado de cada pedido se ve en <Link href="/cuenta/pedidos" className="link">Mis pedidos</Link>.</p>

          <h2>7. Cancelaciones, retracto y reembolsos</h2>
          <p>Puedes cancelar un pedido sin pagar en cualquier momento. Una vez pagado, puedes retractarte dentro de los 5 días hábiles siguientes mientras la entrega no haya comenzado; después, por tratarse de bienes digitales entregados a tu cuenta, no aplica el retracto. Si no podemos entregar, te devolvemos el dinero. Detalles en la <Link href="/reembolsos" className="link">política de reembolsos</Link>.</p>

          <h2>8. Usos no permitidos</h2>
          <p>No se permite comprar con medios de pago ajenos sin autorización, usar cuentas robadas, automatizar compras, intentar evadir los controles de seguridad ni abrir contracargos sobre pedidos entregados. Si se abre un contracargo, detenemos la entrega pendiente, respondemos con las pruebas del pedido y pausamos las compras de la cuenta mientras se resuelve. Esto no limita tu derecho a reclamar un cobro que no reconoces o un pedido que no recibiste. Podemos cancelar pedidos y cuentas involucrados en fraude y reportarlo a las autoridades y a la pasarela.</p>

          <h2>9. Reclamos</h2>
          <p>Escríbenos por el <Link href="/soporte" className="link">chat de soporte</Link> o a {l.email} con el código de tu pedido. Respondemos en máximo 15 días hábiles. Si no quedas conforme, puedes acudir a la Superintendencia de Industria y Comercio.</p>

          <h2>10. Datos personales</h2>
          <p>Tratamos tus datos según la <Link href="/privacidad" className="link">política de privacidad y tratamiento de datos</Link>.</p>

          <h2>11. Ley aplicable</h2>
          <p>Estos términos se rigen por las leyes de la República de Colombia, incluido el Estatuto del Consumidor (Ley 1480 de 2011).</p>
        </article>
      </div>
    </div>
  );
}
