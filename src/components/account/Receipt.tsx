import type { OrderFile } from "@/server/chargebacks";
import { legalInfo } from "@/server/legal";
import { COUNTRIES } from "@/server/domain/catalogSeed";
import { FULFILLMENT_LABEL, OVERALL_LABEL, PAYMENT_LABEL } from "@/server/domain/lifecycle";
import { formatMoney } from "@/server/domain/money";
import { SIGNATURE_BOX, strokePath } from "@/server/domain/paymentRisk";

const when = (iso: string) => new Date(iso).toLocaleString("es-CO", { timeZone: "America/Bogota", dateStyle: "medium", timeStyle: "medium" });
const EVENT: Record<string, string> = { created: "Pedido creado y términos aceptados", attempt_created: "Se abrió la página de pago", transfer_claimed: "El cliente avisó su transferencia", paid: "Pago confirmado", queued: "Entrega en cola", review: "Revisión de seguridad", in_progress: "Entrega iniciada", delivered: "Entregado", requires_action: "Requiere acción del cliente", chargeback: "Contracargo recibido", requested: "Reembolso solicitado", refunded: "Reembolsado", cancelled: "Cancelado", failed: "Fallido", expired: "Vencido", pending: "Nuevo intento de pago" };

/** Comprobante del cliente. Con `evidence` agrega lo que pide la pasarela para responder un contracargo (solo para el equipo). */
export function Receipt({ file, evidence = false }: { file: OrderFile; evidence?: boolean }) {
  const { order: o, customer, attempts, messages } = file;
  const a = o.accepted;
  const l = legalInfo();
  const money = (n: number) => formatMoney(n, o.currency);
  const paidAt = o.history.find((h) => h.area === "payment" && h.status === "paid")?.at;
  return (
    <article className="cdoc">
      <header className="cdoc__head">
        <div>
          <strong className="cdoc__brand">Dussets Store</strong>
          <span>{l.name} · {l.id}</span>
          <span>{l.city} · {l.email}</span>
        </div>
        <div className="cdoc__id">
          <h1>{evidence ? "Pruebas del pedido" : "Comprobante de compra"}</h1>
          <strong>{o.code}</strong>
          <span>{when(o.createdAt)}</span>
          {o.demo && <span>Pedido de prueba</span>}
        </div>
      </header>

      <section>
        <h2>Compra</h2>
        <dl className="cdoc__dl">
          <div><dt>Cliente</dt><dd>{customer.username ? `@${customer.username}` : "—"}{customer.email ? ` · ${customer.email}` : ""}</dd></div>
          <div><dt>País</dt><dd>{COUNTRIES.find((c) => c.code === o.country)?.name ?? o.country}</dd></div>
          <div><dt>Medio de pago</dt><dd>{a.paymentMethodName}</dd></div>
          <div><dt>Pago</dt><dd>{PAYMENT_LABEL[o.payment]}{paidAt ? ` · ${when(paidAt)}` : ""}</dd></div>
          <div><dt>Estado</dt><dd>{OVERALL_LABEL[file.status as keyof typeof OVERALL_LABEL] ?? "Cancelado"}</dd></div>
        </dl>
        <table className="cdoc__table">
          <thead><tr><th>Producto</th><th>Recibe</th><th>Entrega</th><th>Valor</th></tr></thead>
          <tbody>
            {o.lines.map((x) => (
              <tr key={x.id}>
                <td>{x.quantity > 1 ? `${x.quantity} × ` : ""}{x.name}{x.robux?.passId ? ` · pase ${x.robux.passId}` : ""}</td>
                <td>{x.kind === "membership" ? "Cuenta de la tienda" : `@${x.recipient.username} (id ${x.recipient.userId})`}</td>
                <td>{FULFILLMENT_LABEL[x.fulfillment]}</td>
                <td>{money(x.totalMinor)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            {a.discountMinor > 0 && <tr><td colSpan={3}>Descuento</td><td>−{money(a.discountMinor)}</td></tr>}
            {a.feeMinor > 0 && <tr><td colSpan={3}>Cargo del medio de pago</td><td>{money(a.feeMinor)}</td></tr>}
            {a.balanceAppliedMinor > 0 && <tr><td colSpan={3}>Saldo usado</td><td>−{money(a.balanceAppliedMinor)}</td></tr>}
            <tr className="cdoc__total"><td colSpan={3}>Total ({o.currency})</td><td>{money(a.totalMinor)}</td></tr>
          </tfoot>
        </table>
      </section>

      <section>
        <h2>Aceptación</h2>
        <p>El {when(a.at)} el cliente aceptó los términos y condiciones, la política de reembolsos y el tratamiento de datos{a.termsVersion ? ` (versión del ${a.termsVersion})` : ""}.</p>
        {o.signature ? (
          <div className="cdoc__sig">
            <ul>{o.signature.statements.map((t) => <li key={t}>{t}</li>)}</ul>
            <figure>
              {!!o.signature.strokes?.length && <svg viewBox={`0 0 ${SIGNATURE_BOX.width} ${SIGNATURE_BOX.height}`} role="img" aria-label={`Firma de ${o.signature.name}`}>
                {o.signature.strokes.map((s, i) => <path key={i} d={strokePath(s)} />)}
              </svg>}
              <figcaption>{o.signature.strokes?.length ? null : <>Aceptado por<br /></>}{o.signature.name}<br />{when(o.signature.at)}</figcaption>
            </figure>
          </div>
        ) : (
          evidence && <p>Este medio de pago no pide una aceptación adicional.</p>
        )}
      </section>

      {evidence && (
        <>
          <section>
            <h2>Cliente y conexión</h2>
            <dl className="cdoc__dl">
              <div><dt>Cuenta creada</dt><dd>{customer.createdAt ? when(customer.createdAt) : "—"}</dd></div>
              <div><dt>Otros pedidos pagados</dt><dd>{file.previousPaid}</dd></div>
              <div><dt>Dirección IP</dt><dd>{o.client?.ip ?? "No registrada"}</dd></div>
              <div><dt>Dispositivo</dt><dd>{o.client?.userAgent || "No registrado"}</dd></div>
            </dl>
          </section>
          <section>
            <h2>Pagos</h2>
            <table className="cdoc__table">
              <thead><tr><th>Fecha</th><th>Pasarela</th><th>Referencia</th><th>Estado</th><th>Valor</th></tr></thead>
              <tbody>{attempts.map((t) => <tr key={t.id}><td>{when(t.createdAt)}</td><td>{t.provider}</td><td>{t.externalId ?? t.providerRef}{t.claim ? ` · ${t.claim.bank}, ref. ${t.claim.reference}, ${t.claim.payer}` : ""}</td><td>{t.status}</td><td>{formatMoney(t.amountMinor, t.currency)}</td></tr>)}</tbody>
            </table>
          </section>
          <section>
            <h2>Historial</h2>
            <table className="cdoc__table">
              <tbody>{o.history.filter((h) => h.area !== "reward").map((h, i) => <tr key={i}><td>{when(h.at)}</td><td>{EVENT[h.status] ?? h.status}{h.note ? ` · ${h.note}` : ""}</td></tr>)}</tbody>
            </table>
          </section>
          {o.lines.some((x) => x.photos?.length) && (
            <section>
              <h2>Fotos de la entrega</h2>
              <div className="cdoc__photos">
                {o.lines.flatMap((x) => (x.photos ?? []).map((p) => (
                  <figure key={p.id}>
                    {/* Foto privada: necesita la sesión del panel. */}
                    <img src={`/api/orders/${o.code}/photos/${p.id}`} alt={`Entrega de ${x.name}`} />
                    <figcaption>{x.name} · {when(p.at)}</figcaption>
                  </figure>
                )))}
              </div>
            </section>
          )}
          {messages.length > 0 && (
            <section>
              <h2>Conversación con el cliente</h2>
              <table className="cdoc__table">
                <tbody>{messages.map((m) => <tr key={m.id}><td>{when(m.at)}</td><td><strong>{m.role === "user" ? "Cliente" : m.role === "agent" ? "Dussets" : "Asistente"}:</strong> {m.text}</td></tr>)}</tbody>
              </table>
            </section>
          )}
        </>
      )}
      <footer>Todas las horas son de Colombia. Este comprobante no reemplaza una factura electrónica de la DIAN. Dussets Store es independiente de Roblox Corporation.</footer>
    </article>
  );
}
