import type { Metadata } from "next";
import Link from "next/link";
import { legalInfo, LEGAL_UPDATED } from "@/server/legal";

export const metadata: Metadata = { title: "Privacidad y tratamiento de datos", description: "Qué datos guarda Dussets Store, para qué, con quién los comparte, cuánto tiempo y cómo ejercer tus derechos." };

export default function Privacy() {
  const l = legalInfo();
  const ai = process.env.AI_PROVIDER === "anthropic";
  return (
    <div className="page legal-page">
      <div className="wrap">
        <div className="page__head">
          <span className="eyebrow">Legal</span>
          <h1>Política de privacidad y tratamiento de datos personales</h1>
          <p>Última actualización: {LEGAL_UPDATED}. Aplica a Dussets Store y a todos sus canales (página, correo, soporte y Discord).</p>
        </div>
        <article>
          <h2>1. Responsable del tratamiento</h2>
          <p>
            {l.name}, identificado con {l.id}, con domicilio en {l.city}{l.address ? ` (${l.address})` : ""}. Contacto para todo lo relacionado
            con tus datos: <strong>{l.email}</strong>{l.phone ? ` · ${l.phone}` : ""}. Tratamos tus datos conforme a la Ley 1581 de 2012, el
            Decreto 1377 de 2013 (compilado en el Decreto 1074 de 2015) y las demás normas aplicables.
          </p>

          <h2>2. Qué datos recogemos</h2>
          <ul>
            <li><strong>Cuenta:</strong> correo, nombre de usuario de la tienda y tu contraseña guardada como huella cifrada (nunca en texto). Si entras con Google o Discord, ese servicio nos da solo tu correo y un identificador de tu cuenta; nunca tu contraseña. Si compras sin registrarte, guardamos solo tu correo para enviarte el pedido y un enlace para seguirlo.</li>
            <li><strong>Pedidos:</strong> el usuario de Roblox que recibe (y su identificador público), los productos, cantidades, importes, moneda, país y método de pago elegido.</li>
            <li><strong>Pagos:</strong> si pagas por transferencia directa o Binance Pay, vemos los datos que muestra ese pago (como el nombre de quien paga y la referencia) para confirmarlo. Si usas una pasarela, solo recibimos el estado del pago, su identificador y el importe. <strong>Nunca vemos ni guardamos números de tarjeta, códigos de seguridad ni claves bancarias.</strong></li>
            <li><strong>Transferencia directa:</strong> la referencia del comprobante y el nombre o celular desde el que transferiste, para comprobar el pago.</li>
            <li><strong>Prueba de la compra:</strong> la dirección IP y el navegador desde los que haces el pedido y, con medios como la tarjeta, el nombre del titular y lo que aceptaste al pagar. Los usamos para prevenir fraudes y los compartimos con la pasarela o el banco solo si hay una disputa por ese pago.</li>
            <li><strong>Visitas:</strong> contamos cuántas personas entran y llegan al pago por país, según la zona horaria del dispositivo. Son solo sumas por día: no guardamos quién fue. En los pedidos guardamos ese país aproximado.</li>
            <li><strong>Soporte:</strong> los mensajes que nos escribes en el chat.</li>
            <li><strong>Seguridad:</strong> la dirección IP y la fecha de intentos de acceso y de acciones sensibles, para prevenir fraudes.</li>
          </ul>
          <p>No pedimos ni guardamos contraseñas, códigos de verificación ni cookies de tu cuenta de Roblox. Si alguien te los pide en nuestro nombre, no los compartas.</p>

          <h2>3. Para qué los usamos</h2>
          <ul>
            <li>Crear y proteger tu cuenta, y permitirte recuperar el acceso.</li>
            <li>Procesar, entregar y mostrarte el estado de tus pedidos; atender soporte, reembolsos y reclamos.</li>
            <li>Prevenir fraudes, compras automatizadas y accesos indebidos.</li>
            <li>Cumplir obligaciones contables, tributarias y legales.</li>
            <li>Beneficios (saldo, niveles, referidos y membresía) que tú elijas usar.</li>
          </ul>
          <p>No vendemos tus datos ni los usamos para publicidad de terceros. Solo te escribimos sobre tus pedidos, tu cuenta y su seguridad.</p>

          <h2>4. Con quién los compartimos (encargados) y transferencias internacionales</h2>
          <p>Solo con los proveedores necesarios para operar, que tratan los datos por nuestra cuenta y con medidas de seguridad:</p>
          <ul>
            <li><strong>Pasarelas de pago</strong>, si eliges pagar con una: procesan el pago.</li>
            <li><strong>Alojamiento</strong> (servidor contratado con Hostinger) y <strong>Cloudflare</strong> (protección y entrega de la página, Estados Unidos y otros países).</li>
            <li><strong>Resend</strong> (Estados Unidos): envío de correos de la cuenta y de los pedidos.</li>
            <li><strong>Google</strong> y <strong>Discord</strong> (Estados Unidos): solo si eliges entrar con ellos, confirman quién eres.</li>
            <li><strong>Roblox</strong>: consultamos su información pública (usuario y pases) para verificar la entrega.</li>
            {ai && <li><strong>Anthropic</strong> (Estados Unidos): responde el asistente automático del chat. Recibe solo los mensajes de esa conversación.</li>}
          </ul>
          <p>Algunos de estos proveedores están fuera de Colombia. Al aceptar esta política autorizas esa transferencia, que hacemos solo con proveedores que ofrecen niveles adecuados de protección.</p>

          <h2>5. Cuánto tiempo los guardamos</h2>
          <ul>
            <li>Cuenta: mientras la tengas activa. Puedes eliminarla cuando quieras (ver punto 7).</li>
            <li>Pedidos, pagos y reembolsos: 10 años, porque la ley comercial obliga a conservar los soportes contables. Si eliminas tu cuenta se conservan sin tus datos de contacto; el comprobante firmado se guarda como prueba de la compra.</li>
            <li>Mensajes de soporte: hasta que elimines tu cuenta.</li>
            <li>Registros de seguridad: hasta 1 año. Copias de seguridad cifradas: 30 días.</li>
          </ul>

          <h2>6. Menores de edad</h2>
          <p>Las compras deben hacerlas mayores de 18 años, o menores con autorización y acompañamiento de su padre, madre o representante legal, que es quien acepta esta política. Muchos usuarios de Roblox son menores: tratamos su nombre de usuario solo para entregar el pedido y respetando su interés superior.</p>

          <h2>7. Tus derechos y cómo ejercerlos</h2>
          <p>Como titular puedes: conocer, actualizar y rectificar tus datos; pedir prueba de tu autorización; saber cómo los usamos; revocar la autorización o pedir que los suprimamos (cuando no haya un deber legal de conservarlos); acceder a ellos gratis; y presentar quejas ante la Superintendencia de Industria y Comercio.</p>
          <ul>
            <li><strong>Al instante:</strong> en <Link href="/cuenta/ajustes" className="link">Ajustes → Tus datos</Link> puedes descargar todos tus datos o eliminar tu cuenta.</li>
            <li><strong>Por correo:</strong> escribe a {l.email} con tu nombre, el correo de tu cuenta y lo que pides.</li>
          </ul>
          <p>Respondemos las <strong>consultas</strong> en máximo 10 días hábiles (prorrogables 5 días más, avisándote) y los <strong>reclamos</strong> en máximo 15 días hábiles (prorrogables 8 días más). Si no quedas conforme, puedes acudir a la Superintendencia de Industria y Comercio.</p>

          <h2>8. Cómo los protegemos</h2>
          <p>Conexión cifrada (HTTPS) en toda la página; contraseñas guardadas con una huella cifrada lenta (scrypt); sesiones que se cierran de verdad; límites contra intentos repetidos; panel de administración con verificación en dos pasos y registro de cada acción; secretos cifrados; copias de seguridad cifradas. Si ocurre un incidente que afecte tus datos, te avisaremos y lo reportaremos a la Superintendencia de Industria y Comercio como exige la ley.</p>

          <h2>9. Cookies y almacenamiento del navegador</h2>
          <p>Usamos solo lo necesario para que la tienda funcione: la cookie de tu sesión, la de tu moneda y el carrito guardado en tu navegador. No usamos cookies de publicidad ni de seguimiento. Contamos eventos de uso anónimos, sin datos personales.</p>

          <h2>10. Cambios</h2>
          <p>Si cambiamos esta política de forma importante, lo avisaremos en la página y por correo antes de aplicarlo.</p>
        </article>
      </div>
    </div>
  );
}
