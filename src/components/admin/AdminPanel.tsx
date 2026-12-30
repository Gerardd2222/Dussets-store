"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { Db, Product, Fulfillment, Conversation, WebhookEvent, Game } from "@/server/store";
import type { PublicOrderV2 } from "@/server/checkout";
import { OVERALL_LABEL, FULFILLMENT_LABEL, PAYMENT_LABEL, nextFulfillment, type FulfillmentStatus } from "@/server/domain/lifecycle";
import { CURRENCY_EXPONENT, formatMoney, formatRobux, type CurrencyCode } from "@/server/domain/money";
import { FinanceTab, type FinanceData } from "./FinanceTab";
import { VisitsTab } from "./VisitsTab";
import { ClientsTab, type CrmData } from "./ClientsTab";
import { DeliveryPhotos, type Photo, type SendPhoto } from "./DeliveryPhotos";

type AdminProduct = Pick<Product, "key" | "gameSlug" | "name" | "categoryLabel" | "commercialCategory" | "itemType" | "robloxKind" | "roblox" | "published" | "availability" | "featured" | "priceOverride" | "delivery"> & {
  image: string | null;
  priceCOP: number | null;
  giftRobux: number | null;
  giftInName: boolean;
  source: string;
  assetUse: string;
};
type QueueItem = Fulfillment & {
  chargeback: boolean;
  code: string;
  payment: string;
  line: { photos: Photo[]; name: string; kind: string; quantity: number; recipient: { userId: number; username: string }; robux: { net: number; method: string; gross: number | null; passId: number | null } | null };
};
type AdminData = Pick<Db, "prices" | "countries" | "deliveryMethods" | "paymentMethods" | "reviews" | "faqs" | "settings" | "audit"> & {
  orders: Array<PublicOrderV2 & { email: string | null; chargeback: { note: string; status: "open" | "won" | "lost" } | null }>;
  queue: QueueItem[];
  webhooks: WebhookEvent[];
  gateways?: Array<{ id: string; configured: boolean; realMoney: boolean; canCharge: boolean }>;
  transfers: TransferItem[];
  configWarnings?: string[];
  conversations: Conversation[];
  games: Array<Game & { products: number }>;
  products: AdminProduct[];
  stats: { orders: number; awaiting: number; queue: number; requiresAction: number; pendingReviews: number; productsVerified: number; productsTotal: number; waitingHuman: number };
  finance: FinanceData;
  crm: CrmData;
  visits: Parameters<typeof VisitsTab>[0]["data"];
  externalSales: Array<{ id: string; label: string }>;
};

type LoginMode = "token" | "enroll" | "otp";

export function AdminLogin({ mode }: { mode: LoginMode }) {
  const router = useRouter();
  const [token, setToken] = useState("");
  const [otp, setOtp] = useState("");
  const [enroll, setEnroll] = useState<{ secret: string; qrSvg: string } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const step: "token" | "scan" | "otp" = mode === "token" ? "token" : mode === "enroll" && !enroll ? "token" : enroll ? "scan" : "otp";

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    const body = step === "token" ? { token } : { otp };
    const r = await fetch("/api/admin/session", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = (await r.json().catch(() => ({}))) as { ok?: boolean; enroll?: { secret: string; qrSvg: string }; message?: string; fields?: Record<string, string> };
    setBusy(false);
    if (r.ok && j.enroll) return setEnroll(j.enroll);
    if (r.ok) return router.refresh();
    setError(j.message ?? Object.values(j.fields ?? {})[0] ?? "No se pudo entrar");
  };

  return (
    <form className="card panel admin-login" style={{ maxWidth: 480 }} noValidate onSubmit={submit}>
      {step === "token" && (
        <>
          <h2>{mode === "enroll" ? "Activa tu verificación en dos pasos" : "Entrar"}</h2>
          {mode === "enroll" && <p className="muted">Es la primera vez que entras con esta cuenta. Escribe la clave del panel para registrar tu app de autenticación (Google Authenticator, Microsoft Authenticator o Authy). Solo se pide esta vez.</p>}
          <div className="field">
            <label htmlFor="token">Clave del panel</label>
            <input id="token" type="password" autoComplete="current-password" value={token} onChange={(e) => setToken(e.target.value)} aria-invalid={!!error} aria-describedby={error ? "tk-err" : "tk-hint"} />
            <p className="field__hint" id="tk-hint">Es el valor de ADMIN_TOKEN en .env.local.{mode === "token" ? " Modo local: sin ADMIN_EMAILS basta la clave; en producción se exige además tu cuenta y tu app de autenticación." : ""}</p>
          </div>
        </>
      )}
      {step === "scan" && enroll && (
        <>
          <h2>Escanea este código</h2>
          <ol className="admin-steps">
            <li>Abre tu app de autenticación y toca <strong>+</strong> → <strong>Escanear código QR</strong>.</li>
            <li>Escanea el código. Aparecerá «Dussets Store» con 6 números que cambian cada 30 segundos.</li>
            <li>Escribe aquí los 6 números para terminar.</li>
          </ol>
          <img className="admin-qr" alt="Código QR para tu app de autenticación" src={`data:image/svg+xml;base64,${typeof window === "undefined" ? "" : window.btoa(enroll.qrSvg)}`} width={200} height={200} />
          <p className="field__hint">¿No puedes escanear? Escribe esta clave en la app: <code className="admin-secret">{enroll.secret.replace(/(.{4})/g, "$1 ").trim()}</code></p>
        </>
      )}
      {step === "otp" && <h2>Verificación en dos pasos</h2>}
      {step !== "token" && (
        <div className="field">
          <label htmlFor="otp">Código de 6 dígitos</label>
          <input id="otp" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))} aria-invalid={!!error} aria-describedby={error ? "tk-err" : undefined} />
          {step === "otp" && <p className="field__hint">Ábrelo en tu app de autenticación (Dussets Store).</p>}
        </div>
      )}
      {error && <p className="field__error" id="tk-err" role="alert">{error}</p>}
      <button type="submit" className="btn btn--primary" style={{ marginTop: 20 }} disabled={busy}>{busy ? "Verificando…" : step === "token" ? (mode === "enroll" ? "Continuar" : "Entrar al panel") : "Entrar al panel"}</button>
    </form>
  );
}

const TABS = ["Finanzas", "Clientes", "Visitas", "Cola de entrega", "Transferencias", "Pedidos", "Catálogo", "Juegos", "Soporte", "Precios", "Reseñas", "Ajustes", "Preguntas", "Auditoría"] as const;
type Act = (body: unknown, ok?: string) => Promise<boolean>;
type TransferItem = { ref: string; code: string; demo: boolean; amountMinor: number; currency: CurrencyCode; createdAt: string; expiresAt: string; claim: { at: string; reference: string; payer: string; bank: string } | null; customer: string };

export function AdminPanel() {
  const [data, setData] = useState<AdminData | null>(null);
  const [tab, setTab] = useState<(typeof TABS)[number]>("Cola de entrega");
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    const r = await fetch("/api/admin", { cache: "no-store" });
    if (r.ok) setData((await r.json()) as AdminData);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const act: Act = async (body, ok = "Guardado") => {
    setMsg("Guardando…");
    const send = (extra: Record<string, unknown> = {}) => fetch("/api/admin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...(body as object), ...extra }) });
    let r = await send();
    // Acción sensible: pide el código de 6 dígitos de la app de autenticación y la repite.
    if (r.status === 428) {
      const otp = window.prompt("Acción sensible. Escribe el código de 6 dígitos de tu app de autenticación:")?.trim();
      if (!otp) {
        setMsg("Cancelado: la acción necesita tu código.");
        return false;
      }
      r = await send({ otp });
    }
    if (r.status === 403) {
      setMsg("Tu sesión del panel se cerró (30 minutos sin uso). Vuelve a entrar.");
      setTimeout(() => window.location.reload(), 1500);
      return false;
    }
    const j = (await r.json()) as { data?: AdminData; result?: { status?: string; note?: string }; message?: string };
    if (r.ok && j.data) {
      setData(j.data);
      setMsg(j.result?.note ? `Bloqueado: ${j.result.note}` : ok);
      return true;
    }
    setMsg(j.message ?? "Error al guardar");
    return false;
  };

  const sendPhoto: SendPhoto = async (init, ok) => {
    setMsg("Guardando…");
    const r = await fetch("/api/admin/evidence", init).catch(() => null);
    const j = (await r?.json().catch(() => null)) as { data?: AdminData; message?: string } | null;
    if (r?.ok && j?.data) setData(j.data);
    setMsg(r?.ok ? ok : r?.status === 403 ? "Tu sesión del panel se cerró. Vuelve a entrar." : j?.message ?? "No se pudo guardar la foto. Intenta de nuevo.");
    return !!r?.ok;
  };

  if (!data) return <p className="muted">Cargando panel…</p>;
  const s = data.stats;

  return (
    <div>
      {!!data.configWarnings?.length && (
        <div className="notice notice--warn admin-warn" role="status">
          <strong>Pendiente de configurar antes de vender:</strong>
          <ul>{data.configWarnings.map((w) => <li key={w}>{w}</li>)}</ul>
        </div>
      )}
      <div className="admin-grid">
        <div className="card stat"><strong>{s.queue}</strong><span>En cola de entrega</span></div>
        <div className="card stat"><strong>{s.requiresAction}</strong><span>Requieren acción</span></div>
        <div className="card stat"><strong>{s.awaiting}</strong><span>Pagos pendientes</span></div>
        <div className="card stat"><strong>{s.productsVerified}/{s.productsTotal}</strong><span>Productos habilitados</span></div>
        <div className="card stat"><strong>{s.waitingHuman}</strong><span>Conversaciones esperando</span></div>
        <div className="card stat"><strong>{s.pendingReviews}</strong><span>Reseñas por revisar</span></div>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
        <div className="admin-tabs" role="tablist" aria-label="Secciones del panel">
          {TABS.map((t) => (
            <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>{t}</button>
          ))}
        </div>
        <p className="muted" role="status" aria-live="polite">{msg}</p>
      </div>
      {tab === "Finanzas" && <FinanceTab key={JSON.stringify(data.finance.settings)} data={data.finance} act={act} />}
      {tab === "Clientes" && <ClientsTab data={data.crm} finance={data.finance.settings} act={act} />}
      {tab === "Visitas" && <VisitsTab data={data.visits} />}
      {tab === "Cola de entrega" && <QueueTab data={data} act={act} sendPhoto={sendPhoto} />}
      {tab === "Transferencias" && <TransfersTab data={data} act={act} />}
      {tab === "Pedidos" && <OrdersTab data={data} act={act} sendPhoto={sendPhoto} />}
      {tab === "Catálogo" && <CatalogTab data={data} act={act} />}
      {tab === "Juegos" && <GamesTab data={data} act={act} />}
      {tab === "Soporte" && <SupportTab data={data} act={act} />}
      {tab === "Precios" && (
        <>
          <RatesTab data={data} act={act} />
          <PricesTab data={data} act={act} />
        </>
      )}
      {tab === "Reseñas" && (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Usuario</th><th>Nota</th><th>Comentario</th><th>Compra</th><th>Estado</th><th>Acción</th></tr></thead>
            <tbody>
              {data.reviews.map((r) => (
                <tr key={r.id}>
                  <td>{r.name}{r.demo && <> <span className="tag tag--demo">Demo</span></>}</td>
                  <td>{r.rating}/5</td>
                  <td style={{ maxWidth: 380 }}>{r.comment}</td>
                  <td>
                    {r.orderCode ?? (r.demo ? "—" : data.externalSales.length ? (
                      <select className="input" value={r.externalSaleId ?? ""} aria-label={`Compra de ${r.name}`} onChange={(e) => act({ action: "reviewPurchase", id: r.id, saleId: e.target.value || null }, e.target.value ? "Compra verificada" : "Reseña sin compra verificada")}>
                        <option value="">Sin compra verificada</option>
                        {data.externalSales.filter((x) => x.id === r.externalSaleId || !data.reviews.some((y) => y.externalSaleId === x.id)).map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
                      </select>
                    ) : <span className="muted">Para verificarla, registra su venta en Clientes</span>)}
                    {r.verified && <div><small>✓ Compra verificada</small></div>}
                  </td>
                  <td>{r.status}</td>
                  <td style={{ display: "flex", gap: 6 }}>
                    <button className="mini-btn" onClick={() => act({ action: "review", id: r.id, status: "approved" })}>Aprobar</button>
                    <button className="mini-btn" onClick={() => act({ action: "review", id: r.id, status: "rejected" })}>Ocultar</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {tab === "Ajustes" && (
        <>
          <PaymentSafetyForm data={data} act={act} />
          <SettingsTab data={data} act={act} />
        </>
      )}
      {tab === "Preguntas" && <FaqTab data={data} act={act} />}
      {tab === "Auditoría" && (
        <>
          <h3 className="admin-h3">Webhooks recientes</h3>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Recibido</th><th>Evento</th><th>Tipo</th><th>Referencia</th><th>Resultado</th></tr></thead>
              <tbody>{data.webhooks.map((w) => <tr key={w.id}><td>{new Date(w.receivedAt).toLocaleString("es-CO")}</td><td>{w.id.slice(0, 14)}…</td><td>{w.type}</td><td>{w.providerRef}</td><td>{w.outcome} · {w.detail}</td></tr>)}</tbody>
            </table>
          </div>
          <h3 className="admin-h3">Historial de cambios</h3>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Fecha</th><th>Quién</th><th>Acción</th><th>Detalle</th></tr></thead>
              <tbody>{data.audit.map((a) => <tr key={a.id}><td>{new Date(a.at).toLocaleString("es-CO")}</td><td>{a.actor}</td><td>{a.action}</td><td>{a.detail}</td></tr>)}</tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

const STEP_LABEL: Record<FulfillmentStatus, string> = { waiting_payment: "", queued: "Volver a cola", requires_action: "Requiere acción", in_progress: "Empezar entrega", delivered: "Marcar entregado", failed: "Marcar fallo", cancelled: "Cancelar" };
const STEP_ACTION: Partial<Record<FulfillmentStatus, string>> = { queued: "requeue", requires_action: "requires_action", in_progress: "start", delivered: "deliver", failed: "fail", cancelled: "cancel" };

function QueueTab({ data, act, sendPhoto }: { data: AdminData; act: Act; sendPhoto: SendPhoto }) {
  const [notes, setNotes] = useState<Record<string, string>>({});
  if (!data.queue.length) return <p className="muted card panel">No hay entregas pendientes.</p>;
  return (
    <div className="queue">
      {data.queue.map((q) => (
        <div key={q.id} className={`card panel queue__item queue__item--${q.status}`}>
          <div className="queue__top">
            <strong>{q.code}</strong>
            <span className={`fbadge fbadge--${q.status}`}>{FULFILLMENT_LABEL[q.status]}</span>
            <span className="muted">Pago: {PAYMENT_LABEL[q.payment as keyof typeof PAYMENT_LABEL] ?? q.payment} · intentos {q.attempts}</span>
          </div>
          {q.chargeback && <p className="queue__review" role="note">⛔ Contracargo: no lo entregues. El banco está devolviendo el dinero.</p>}
          {q.review && <p className="queue__review" role="note">⚠ Revisar antes de entregar: {q.review}. Confirma el pago en la pasarela y que el comprador sea legítimo.</p>}
          <p><strong>{q.line.quantity > 1 ? `${q.line.quantity} × ` : ""}{q.line.name}</strong> → @{q.line.recipient.username} (id {q.line.recipient.userId})</p>
          <p className="muted">{q.instructions}</p>
          {q.evidence.length > 0 && <ul className="queue__ev">{q.evidence.map((e, i) => <li key={i}>{new Date(e.at).toLocaleString("es-CO")} · {e.by}: {e.note}</li>)}</ul>}
          <DeliveryPhotos code={q.code} lineId={q.lineId} photos={q.line.photos} send={sendPhoto}>
            <textarea placeholder="Nota de la entrega (el cliente la ve)" value={notes[q.id] ?? ""} onChange={(e) => setNotes({ ...notes, [q.id]: e.target.value })} aria-label={`Nota para ${q.code}`} />
          </DeliveryPhotos>
          <p className="field__hint">Para marcar entregado agrega una foto (o pega una captura con Ctrl+V) o una nota. El cliente ve las fotos en su pedido cuando lo marcas entregado.</p>
          <div className="btn-row">
            {nextFulfillment(q.status).map((to) => STEP_ACTION[to] && (
              <button key={to} className="mini-btn" onClick={async () => { if (await act({ action: "fulfillment", code: q.code, lineId: q.lineId, step: STEP_ACTION[to], note: notes[q.id] || undefined }, FULFILLMENT_LABEL[to])) setNotes({ ...notes, [q.id]: "" }); }}>
                {STEP_LABEL[to]}
              </button>
            ))}
          </div>
          {q.line.robux?.method === "gamepass" && <p className="field__hint">Al empezar, el servidor vuelve a leer el pase en Roblox. Si cambió, pasa solo a «requiere acción».</p>}
        </div>
      ))}
    </div>
  );
}

function OrdersTab({ data, act, sendPhoto }: { data: AdminData; act: Act; sendPhoto: SendPhoto }) {
  const [reason, setReason] = useState<Record<string, string>>({});
  return (
    <div className="table-wrap">
      <table className="table">
        <thead><tr><th>Pedido</th><th>Cliente</th><th>Estado</th><th>Pago</th><th>Líneas</th><th>Total</th><th>Acciones</th></tr></thead>
        <tbody>
          {data.orders.map((o) => (
            <tr key={o.code}>
              <td>{o.code}{o.demo && <> <span className="tag tag--demo">Demo</span></>}<br /><small className="muted">{new Date(o.createdAt).toLocaleString("es-CO")}</small></td>
              <td>{o.email}</td>
              <td>{OVERALL_LABEL[o.status]}</td>
              <td>{PAYMENT_LABEL[o.payment]}</td>
              <td>{o.lines.map((l) => <div key={l.id}><small>{l.name} → @{l.recipient.username}: {FULFILLMENT_LABEL[l.fulfillment]}</small>{l.fulfillment === "delivered" && o.payment === "paid" && <DeliveryPhotos code={o.code} lineId={l.id} photos={l.photos ?? []} send={sendPhoto} />}</div>)}</td>
              <td>{formatMoney(o.accepted.totalMinor, o.currency)}</td>
              <td>
                <a className="mini-btn" style={{ display: "inline-flex", alignItems: "center", marginBottom: 6, textDecoration: "none" }} href={`/admin/pruebas/${o.code}`} target="_blank" rel="noopener">Pruebas (PDF)</a>
                {o.chargeback ? (
                  <div style={{ display: "grid", gap: 6 }}>
                    <small className="field__error">Contracargo {o.chargeback.status === "open" ? "en disputa" : o.chargeback.status === "won" ? "ganado" : "perdido"}: {o.chargeback.note}</small>
                    {o.chargeback.status === "open" && (
                      <>
                        <button className="mini-btn" onClick={() => act({ action: "chargebackResult", code: o.code, result: "won" }, "Contracargo ganado")}>Lo ganamos</button>
                        <button className="mini-btn" onClick={() => act({ action: "chargebackResult", code: o.code, result: "lost" }, "Contracargo perdido")}>Lo perdimos</button>
                      </>
                    )}
                  </div>
                ) : o.payment === "paid" ? (
                  <div style={{ display: "grid", gap: 6 }}>
                    <input className="mini-input" placeholder="Motivo o nota" value={reason[o.code] ?? ""} onChange={(e) => setReason({ ...reason, [o.code]: e.target.value })} aria-label={`Motivo para ${o.code}`} />
                    <button className="mini-btn" disabled={(reason[o.code] ?? "").trim().length < 5} onClick={() => act({ action: "refund", code: o.code, reason: reason[o.code] }, "Reembolsado")}>Reembolsar</button>
                    <button className="mini-btn" disabled={(reason[o.code] ?? "").trim().length < 5} onClick={() => { if (confirm(`¿Registrar un contracargo en ${o.code}? El cliente queda bloqueado para comprar y la entrega se detiene.`)) void act({ action: "chargeback", code: o.code, note: reason[o.code] }, "Contracargo registrado y cliente bloqueado"); }}>Contracargo</button>
                  </div>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const ITEM_TYPES = ["gamepass", "consumable", "game_currency", "permanent_fruit", "bundle", "tradeable_item", "other", "unclassified"] as const;
const GIFT_LABEL = { pending: "Pendiente", verified: "Verificado", unavailable: "No disponible", retired: "Retirado" } as const;

function ProductEditor({ p, act, onClose }: { p: AdminProduct; act: Act; onClose: () => void }) {
  const [d, setD] = useState({ ...p.delivery, evidenceNote: "" });
  const [itemType, setItemType] = useState(p.itemType);
  const [override, setOverride] = useState(p.priceOverride.COP != null ? String(p.priceOverride.COP) : "");
  return (
    <tr className="peditor">
      <td colSpan={8}>
        <div className="peditor__grid">
          <label className="field"><span>Estado de entrega</span>
            <select value={d.giftingStatus} onChange={(e) => setD({ ...d, giftingStatus: e.target.value as typeof d.giftingStatus })}>
              {Object.entries(GIFT_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label className="field"><span>Método real de entrega</span>
            <select value={d.kind} onChange={(e) => setD({ ...d, kind: e.target.value as typeof d.kind })}>
              <option value="unset">Sin definir</option><option value="gift_in_game">Regalo dentro del juego</option><option value="trade">Trade</option><option value="manual_in_game">Entrega manual en juego</option>
            </select>
          </label>
          <label className="field"><span>Tipo de producto</span>
            <select value={itemType} onChange={(e) => setItemType(e.target.value as typeof itemType)}>{ITEM_TYPES.map((t) => <option key={t}>{t}</option>)}</select>
          </label>
          <label className="field"><span>Precio manual COP (vacío = Robux × tarifa)</span><input inputMode="numeric" value={override} onChange={(e) => setOverride(e.target.value.replace(/\D/g, ""))} /></label>
          <label className="field"><span>Requisitos del destinatario</span><input value={d.recipientRequirements ?? ""} onChange={(e) => setD({ ...d, recipientRequirements: e.target.value || null })} /></label>
          <label className="field"><span>Fuente de la verificación</span><input value={d.source ?? ""} onChange={(e) => setD({ ...d, source: e.target.value || null })} placeholder="Enlace o descripción" /></label>
          <label className="check-row"><input type="checkbox" checked={d.requiresOnline} onChange={(e) => setD({ ...d, requiresOnline: e.target.checked })} /> Requiere estar conectado</label>
          <label className="field peditor__wide"><span>Evidencia operativa (obligatoria para «Verificado»)</span><textarea value={d.evidenceNote} onChange={(e) => setD({ ...d, evidenceNote: e.target.value })} placeholder="Qué se probó, con qué cuenta y resultado" /></label>
        </div>
        {p.delivery.evidence.length > 0 && <ul className="queue__ev">{p.delivery.evidence.map((e, i) => <li key={i}>{new Date(e.at).toLocaleDateString("es-CO")} · {e.by}: {e.note}</li>)}</ul>}
        <p className="field__hint">Referencia: <a href={p.source} target="_blank" rel="noopener noreferrer" className="link">{p.source}</a>{p.giftInName ? " · el nombre de la referencia incluye GIFT (señal comercial, no prueba técnica)" : ""} · Imagen: {p.assetUse}</p>
        <div className="btn-row">
          <button className="btn btn--primary btn--sm" onClick={async () => { if (await act({ action: "product", product: { key: p.key, itemType, priceOverrideCOP: override ? Number(override) : null, delivery: { kind: d.kind, requiresOnline: d.requiresOnline, recipientRequirements: d.recipientRequirements, giftingStatus: d.giftingStatus, source: d.source, evidenceNote: d.evidenceNote || undefined } } })) onClose(); }}>Guardar</button>
          {p.roblox?.status === "candidate" && <button className="btn btn--secondary btn--sm" onClick={() => act({ action: "product", product: { key: p.key, robloxConfirmed: true } }, "Coincidencia con Roblox confirmada")}>Confirmar coincidencia con Roblox</button>}
          <button className="btn btn--secondary btn--sm" onClick={onClose}>Cerrar</button>
        </div>
      </td>
    </tr>
  );
}

function CatalogTab({ data, act }: { data: AdminData; act: Act }) {
  const [game, setGame] = useState("blox-fruits");
  const [status, setStatus] = useState("all");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const list = useMemo(
    () => data.products.filter((p) => (game === "all" || p.gameSlug === game) && (status === "all" || p.delivery.giftingStatus === status) && p.name.toLowerCase().includes(q.toLowerCase())),
    [data.products, game, status, q],
  );
  return (
    <div>
      <div className="admin-filters">
        <select value={game} onChange={(e) => setGame(e.target.value)} aria-label="Juego"><option value="all">Todos los juegos</option>{data.games.map((g) => <option key={g.slug} value={g.slug}>{g.name}</option>)}</select>
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Verificación"><option value="all">Toda verificación</option>{Object.entries(GIFT_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <input className="mini-input" placeholder="Buscar producto" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar producto" />
        <span className="muted">{list.length} productos</span>
      </div>
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>Producto</th><th>Categoría / tipo</th><th>Roblox</th><th>Precio COP</th><th>Entrega</th><th>Publicado</th><th>Selección</th><th></th></tr></thead>
          <tbody>
            {list.slice(0, 200).map((p) => (
              <FragmentRow key={p.key} p={p} act={act} open={open === p.key} setOpen={(o) => setOpen(o ? p.key : null)} />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function FragmentRow({ p, act, open, setOpen }: { p: AdminProduct; act: Act; open: boolean; setOpen: (o: boolean) => void }) {
  return (
    <>
      <tr>
        <td><div className="cell-user">{p.image ? <img src={p.image} alt="" width={36} height={36} style={{ borderRadius: 6 }} /> : <span className="tag">Sin imagen</span>} {p.name}</div></td>
        <td>{p.categoryLabel}<br /><small className="muted">{p.itemType}{p.robloxKind !== "unknown" ? ` · ${p.robloxKind}` : ""}</small></td>
        <td>{p.roblox?.priceInRobux != null ? `${formatRobux(p.roblox.priceInRobux)} R$` : "—"}<br /><small className="muted">{p.roblox?.status ?? "sin coincidencia"}</small>{p.giftRobux != null && p.giftRobux !== p.roblox?.priceInRobux && <><br /><small className="muted">Regalo: {formatRobux(p.giftRobux)} R$</small></>}</td>
        <td>{p.priceCOP != null ? formatMoney(p.priceCOP, "COP") : "—"}{p.priceOverride.COP != null && <small className="muted"> (manual)</small>}</td>
        <td><span className={`fbadge ${p.delivery.giftingStatus === "verified" ? "fbadge--delivered" : p.delivery.giftingStatus === "pending" ? "fbadge--queued" : "fbadge--cancelled"}`}>{GIFT_LABEL[p.delivery.giftingStatus]}</span></td>
        <td><input type="checkbox" checked={p.published} onChange={(e) => act({ action: "product", product: { key: p.key, published: e.target.checked } })} aria-label={`Publicado: ${p.name}`} /></td>
        <td><input type="checkbox" checked={p.featured} onChange={(e) => act({ action: "product", product: { key: p.key, featured: e.target.checked } })} aria-label={`Selección Dussets: ${p.name}`} /></td>
        <td><button className="mini-btn" onClick={() => setOpen(!open)}>{open ? "Cerrar" : "Editar"}</button></td>
      </tr>
      {open && <ProductEditor p={p} act={act} onClose={() => setOpen(false)} />}
    </>
  );
}

function GamesTab({ data, act }: { data: AdminData; act: Act }) {
  return (
    <div className="table-wrap">
      <table className="table">
        <thead><tr><th>#</th><th>Juego</th><th>Prioridad</th><th>Productos</th><th>Roblox</th><th>Estado</th><th>Revisión</th></tr></thead>
        <tbody>
          {data.games.map((g) => (
            <tr key={g.slug}>
              <td>{g.order}</td>
              <td><div className="cell-user">{g.icon && <img src={g.icon} alt="" width={32} height={32} style={{ borderRadius: 6 }} />} {g.name}</div></td>
              <td>{g.priority}</td>
              <td>{g.products}</td>
              <td>{g.roblox ? <>{g.roblox.robloxName} <small className="muted">({g.roblox.universeId}, {g.roblox.status})</small>{g.roblox.status === "candidate" && <> <button className="mini-btn" onClick={() => act({ action: "game", game: { slug: g.slug, robloxConfirmed: true } })}>Confirmar</button></>}</> : "—"}</td>
              <td>
                <select value={g.status} onChange={(e) => act({ action: "game", game: { slug: g.slug, status: e.target.value } })} aria-label={`Estado de ${g.name}`}>
                  <option value="published">Publicado</option><option value="draft">Borrador</option>
                </select>
              </td>
              <td>{g.reviewedAt}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="field__hint">La prioridad A/B/C es editorial para el lanzamiento, no un ranking medido. Las coincidencias con Roblox salen de la búsqueda pública y deben confirmarse.</p>
    </div>
  );
}

function SupportTab({ data, act }: { data: AdminData; act: Act }) {
  const [text, setText] = useState<Record<string, string>>({});
  if (!data.conversations.length) return <p className="muted card panel">Nadie ha pedido hablar con una persona.</p>;
  return (
    <div className="queue">
      {data.conversations.map((c) => (
        <div key={c.id} className="card panel">
          <p><strong>Conversación {c.id.slice(0, 10)}</strong> <span className="muted">· {c.status} · {new Date(c.updatedAt).toLocaleString("es-CO")}</span></p>
          <ul className="support-log">{c.messages.map((m) => <li key={m.id} className={`msg msg--${m.role}`}><small className="msg__who">{m.role}</small><p>{m.text}</p></li>)}</ul>
          <textarea value={text[c.id] ?? ""} onChange={(e) => setText({ ...text, [c.id]: e.target.value })} placeholder="Respuesta del equipo" aria-label="Respuesta" />
          <button className="mini-btn" disabled={(text[c.id] ?? "").trim().length < 2} onClick={async () => { if (await act({ action: "reply", conversationId: c.id, text: text[c.id] }, "Respuesta enviada")) setText({ ...text, [c.id]: "" }); }}>Responder</button>
        </div>
      ))}
    </div>
  );
}

function RatesTab({ data, act }: { data: AdminData; act: Act }) {
  const r = data.settings.itemRates.COP;
  const [rate, setRate] = useState(String(r?.minorPerRobux ?? ""));
  const [round, setRound] = useState(String(r?.roundToMinor ?? 1));
  const rw = data.settings.rewards;
  const [cb, setCb] = useState(String(rw.cashbackBps));
  const [xpUnit, setXpUnit] = useState(String(rw.xpPerMajorUnits.unitMinor));
  const [xp, setXp] = useState(String(rw.xpPerMajorUnits.xp));
  return (
    <div className="card panel admin-rates">
      <h3>Tarifa para ítems de juegos (COP)</h3>
      <p className="field__hint">Precio del ítem = precio oficial en Robux × esta tarifa, redondeado hacia arriba. Sin tarifa en una moneda, no hay precio en esa moneda.</p>
      <div className="btn-row">
        <label className="field"><span>COP por Robux</span><input inputMode="numeric" value={rate} onChange={(e) => setRate(e.target.value.replace(/\D/g, ""))} /></label>
        <label className="field"><span>Redondeo (COP)</span><input inputMode="numeric" value={round} onChange={(e) => setRound(e.target.value.replace(/\D/g, ""))} /></label>
        <button className="mini-btn" onClick={() => act({ action: "rate", rate: { currency: "COP", minorPerRobux: Number(rate), roundToMinor: Number(round) } })}>Guardar tarifa</button>
      </div>
      <h3>Beneficios {rw.demo && <span className="tag tag--demo">Demo</span>}</h3>
      <div className="btn-row">
        <label className="field"><span>Cashback (puntos básicos, 100 = 1 %)</span><input inputMode="numeric" value={cb} onChange={(e) => setCb(e.target.value.replace(/\D/g, ""))} /></label>
        <label className="field"><span>XP cada (COP)</span><input inputMode="numeric" value={xpUnit} onChange={(e) => setXpUnit(e.target.value.replace(/\D/g, ""))} /></label>
        <label className="field"><span>XP otorgada</span><input inputMode="numeric" value={xp} onChange={(e) => setXp(e.target.value.replace(/\D/g, ""))} /></label>
        <button className="mini-btn" onClick={() => act({ action: "rewards", rewards: { cashbackBps: Number(cb), xpUnitMinor: Number(xpUnit), xpPerUnit: Number(xp) } })}>Guardar beneficios</button>
      </div>
    </div>
  );
}

function PricesTab({ data, act }: { data: AdminData; act: Act }) {
  const currencies = [...new Set(data.countries.flatMap((c) => c.currencies))] as CurrencyCode[];
  const [currency, setCurrency] = useState<CurrencyCode>("COP");
  const amounts = [...new Set(data.prices.map((p) => p.amount))].sort((a, b) => a - b);
  const exp = CURRENCY_EXPONENT[currency];

  return (
    <div className="card panel">
      <div className="field" style={{ maxWidth: 240 }}>
        <label htmlFor="cur">Moneda</label>
        <select id="cur" value={currency} onChange={(e) => setCurrency(e.target.value as CurrencyCode)}>
          {currencies.map((c) => <option key={c}>{c}</option>)}
        </select>
      </div>
      <p className="field__hint" style={{ margin: "12px 0 20px" }}>
        Escribe el precio en {currency}{exp ? ` con hasta ${exp} decimales` : " en pesos enteros"}. Un precio sin marcar como disponible no se vende.
      </p>
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>Robux</th><th>Grupo</th><th>Gamepass</th></tr></thead>
          <tbody>
            {amounts.map((a) => (
              <tr key={`${currency}-${a}`}>
                <td>{formatRobux(a)}</td>
                {(["group", "gamepass"] as const).map((m) => (
                  <td key={m}><PriceCell data={data} amount={a} method={m} currency={currency} act={act} /></td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function PriceCell({ data, amount, method, currency, act }: { data: AdminData; amount: number; method: "group" | "gamepass"; currency: CurrencyCode; act: Act }) {
  const p = data.prices.find((x) => x.amount === amount && x.method === method && x.currency === currency);
  const exp = CURRENCY_EXPONENT[currency];
  const [val, setVal] = useState(p ? (p.priceMinor / 10 ** exp).toFixed(exp) : "");
  const [avail, setAvail] = useState(p?.available ?? false);
  return (
    <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
      <input className="mini-input" inputMode="decimal" aria-label={`Precio ${amount} ${method} ${currency}`} value={val} onChange={(e) => setVal(e.target.value)} />
      <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 13 }}>
        <input type="checkbox" checked={avail} onChange={(e) => setAvail(e.target.checked)} /> Disponible
      </label>
      <button
        className="mini-btn"
        onClick={() => {
          // Conversión a unidades mínimas sin coma flotante: se separa la parte decimal como texto.
          const [i = "0", f = ""] = val.replace(",", ".").split(".");
          if (!/^\d+$/.test(i) || !/^\d*$/.test(f) || f.length > exp) return;
          const minor = Number(i) * 10 ** exp + Number((f + "0".repeat(exp)).slice(0, exp) || 0);
          act({ action: "price", price: { amount, method, currency, priceMinor: minor, available: avail } }, `Precio de ${amount} ${method} en ${currency} guardado`);
        }}
      >
        Guardar
      </button>
    </div>
  );
}

/** Transferencias directas: el equipo compara la referencia y el importe en su app del banco y aprueba o rechaza. */
function TransfersTab({ data, act }: { data: AdminData; act: Act }) {
  const [reason, setReason] = useState<Record<string, string>>({});
  const blank = { bank: "", kind: "", number: "", holder: "" };
  const [accounts, setAccounts] = useState(data.settings.manualTransfer?.accounts?.length ? data.settings.manualTransfer.accounts : [{ bank: "Nequi", kind: "Celular", number: "", holder: "" }]);
  const [hours, setHours] = useState(String(data.settings.manualTransfer?.payHours ?? 6));
  const money = (t: TransferItem) => formatMoney(t.amountMinor, t.currency);
  return (
    <div className="admin-transfers">
      <section className="card panel">
        <h3>Por revisar ({data.transfers.length})</h3>
        <p className="field__hint">Abre tu app (Nequi, Bancolombia o Binance → Pay → Historial) y busca un ingreso por el <strong>importe exacto</strong> con la referencia que escribió el cliente. Si está, aprueba: el pedido pasa a la cola de entrega. Nunca apruebes solo por una captura de pantalla.</p>
        {data.transfers.length === 0 && <p className="muted">No hay transferencias abiertas.</p>}
        <ul className="transfer-list">
          {data.transfers.map((t) => (
            <li key={t.ref} className={`transfer ${t.claim ? "transfer--claimed" : ""}`}>
              <div className="transfer__top">
                <strong>{t.code}</strong>
                <span className="transfer__amount">{money(t)}</span>
                {t.demo && <span className="tag tag--demo">Demo</span>}
                <span className={`tr-badge ${t.claim ? "tr-badge--warn" : ""}`}>{t.claim ? "El cliente avisó que pagó" : "Esperando transferencia"}</span>
              </div>
              <p className="muted">{t.customer} · pedido {new Date(t.createdAt).toLocaleString("es-CO")} · vence {new Date(t.expiresAt).toLocaleString("es-CO")}</p>
              {t.claim && <p>Desde <strong>{t.claim.payer}</strong> por {t.claim.bank} · referencia <strong>{t.claim.reference}</strong> · avisó {new Date(t.claim.at).toLocaleString("es-CO")}</p>}
              <div className="transfer__actions">
                <button className="mini-btn mini-btn--ok" onClick={() => { if (confirm(`¿Confirmas que recibiste ${money(t)} para ${t.code}?`)) void act({ action: "transfer", ref: t.ref, decision: "approve" }, "Pago aprobado: el pedido pasó a la cola de entrega"); }}>Aprobar: recibí {money(t)}</button>
                <input value={reason[t.ref] ?? ""} onChange={(e) => setReason({ ...reason, [t.ref]: e.target.value })} placeholder="Motivo del rechazo (lo ve el cliente)" aria-label={`Motivo del rechazo de ${t.code}`} />
                <button className="mini-btn" disabled={(reason[t.ref] ?? "").trim().length < 3} onClick={() => void act({ action: "transfer", ref: t.ref, decision: "reject", reason: reason[t.ref] }, "Transferencia rechazada")}>Rechazar</button>
              </div>
            </li>
          ))}
        </ul>
      </section>
      <form
        className="card panel"
        style={{ maxWidth: 720 }}
        onSubmit={(e) => {
          e.preventDefault();
          void act({ action: "transferAccounts", accounts: accounts.filter((a) => a.number.trim()), payHours: Number(hours) || 6 }, "Cuentas guardadas");
        }}
      >
        <h3>Tus cuentas para recibir</h3>
        <p className="field__hint">Las ve el cliente al elegir «Transferencia directa» (en COP). Para cobrar en USDT agrega una fila con Banco o app <strong>Binance</strong>, Tipo <strong>Pay ID</strong> y tu Pay ID: aparece «Binance Pay» para quien pague en USDT. Sin cuentas, el método no aparece. En la demostración se muestran cuentas de ejemplo.</p>
        {accounts.map((a, i) => (
          <div key={i} className="transfer-acc">
            <input value={a.bank} onChange={(e) => setAccounts(accounts.map((x, j) => (j === i ? { ...x, bank: e.target.value } : x)))} placeholder="Nequi, Bancolombia…" aria-label="Banco o app" />
            <input value={a.kind} onChange={(e) => setAccounts(accounts.map((x, j) => (j === i ? { ...x, kind: e.target.value } : x)))} placeholder="Celular, Ahorros, Llave…" aria-label="Tipo" />
            <input value={a.number} onChange={(e) => setAccounts(accounts.map((x, j) => (j === i ? { ...x, number: e.target.value } : x)))} placeholder="Número o llave" aria-label="Número" />
            <input value={a.holder} onChange={(e) => setAccounts(accounts.map((x, j) => (j === i ? { ...x, holder: e.target.value } : x)))} placeholder="Titular" aria-label="Titular" />
            <button type="button" className="mini-btn" onClick={() => setAccounts(accounts.filter((_, j) => j !== i))} aria-label="Quitar cuenta">Quitar</button>
          </div>
        ))}
        {accounts.length < 4 && <button type="button" className="mini-btn" onClick={() => setAccounts([...accounts, blank])}>+ Agregar cuenta</button>}
        <div className="field" style={{ marginTop: 14 }}>
          <label htmlFor="tr-hours">Horas para transferir y avisar</label>
          <input id="tr-hours" type="number" min={1} max={48} value={hours} onChange={(e) => setHours(e.target.value)} />
        </div>
        <button type="submit" className="btn btn--primary">Guardar cuentas</button>
      </form>
    </div>
  );
}

function PaymentSafetyForm({ data, act }: { data: AdminData; act: Act }) {
  const p = data.settings.payments ?? { paused: false, pausedReason: null, reviewAboveRobux: 20000, maxUnpaidPerDay: 5 };
  const [newMax, setNewMax] = useState(String(p.riskyNewMaxRobux ?? 2000));
  const [fx, setFx] = useState(String((p.dlocalFxBps ?? 0) / 100));
  const [reason, setReason] = useState(p.pausedReason ?? "");
  const [review, setReview] = useState(String(p.reviewAboveRobux));
  const [maxUnpaid, setMaxUnpaid] = useState(String(p.maxUnpaidPerDay));
  const save = (paused: boolean) => act({ action: "payments", payments: { paused, pausedReason: reason.trim() || null, reviewAboveRobux: Number(review) || 20000, maxUnpaidPerDay: Number(maxUnpaid) || 5, riskyNewMaxRobux: Number(newMax) || 2000, dlocalFxBps: Math.round(Number(fx) * 100) || 0 } }, paused ? "Pagos pausados" : "Guardado");
  return (
    <section className={`card panel pay-safety ${p.paused ? "pay-safety--paused" : ""}`} style={{ maxWidth: 640, marginBottom: 16 }}>
      <h3>Pagos: seguridad</h3>
      <p className={p.paused ? "field__error" : "muted"}>{p.paused ? "Los pagos están EN PAUSA: nadie puede hacer pedidos ni pagar." : "Los pagos están activos."}</p>
      <div className="field">
        <label htmlFor="pay-reason">Mensaje para los clientes durante la pausa</label>
        <input id="pay-reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Los pagos están en pausa por mantenimiento. Vuelve a intentarlo en un rato." maxLength={160} />
      </div>
      <div className="field">
        <label htmlFor="pay-review">Revisar antes de entregar pedidos desde (equivalente en Robux)</label>
        <input id="pay-review" type="number" min={1000} value={review} onChange={(e) => setReview(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="pay-unpaid">Máximo de pedidos sin pagar por cuenta (24 h)</label>
        <input id="pay-unpaid" type="number" min={1} max={50} value={maxUnpaid} onChange={(e) => setMaxUnpaid(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="pay-newmax">Clientes nuevos con tarjeta: máximo al día (en Robux)</label>
        <input id="pay-newmax" type="number" min={200} value={newMax} onChange={(e) => setNewMax(e.target.value)} />
        <p className="field__hint">Se quita solo cuando el cliente tiene 2 pedidos entregados sin contracargos.</p>
      </div>
      <div className="field">
        <label htmlFor="pay-fx">dLocal Go: colchón por cambio de moneda fuera de Colombia (%)</label>
        <input id="pay-fx" type="number" min={0} max={15} step={0.1} value={fx} onChange={(e) => setFx(e.target.value)} />
        <p className="field__hint">Se suma al total junto con la comisión y el impuesto de cada país. dLocal no publica su costo de cambio: ajústalo con la primera venta real.</p>
      </div>
      <div className="btn-row">
        {p.paused ? (
          <button type="button" className="btn btn--primary" onClick={() => void save(false)}>Reanudar pagos</button>
        ) : (
          <button type="button" className="btn btn--danger" onClick={() => { if (confirm("¿Pausar todos los pagos? Úsalo si sospechas un problema de seguridad.")) void save(true); }}>Pausar pagos (emergencia)</button>
        )}
        <button type="button" className="btn btn--secondary" onClick={() => void save(p.paused)}>Guardar reglas</button>
      </div>
    </section>
  );
}

function SettingsTab({ data, act }: { data: AdminData; act: Act }) {
  const [hours, setHours] = useState(data.settings.supportHours);
  const [claim, setClaim] = useState(data.settings.deliveredRobuxClaim ?? "");
  const [pm, setPm] = useState<Record<string, boolean>>(Object.fromEntries(data.paymentMethods.map((p) => [p.id, p.enabled])));
  const [dm, setDm] = useState<Record<string, boolean>>(Object.fromEntries(data.deliveryMethods.map((m) => [m.id, m.enabled])));
  return (
    <form
      className="card panel"
      style={{ maxWidth: 640 }}
      onSubmit={(e) => {
        e.preventDefault();
        act({ action: "settings", settings: { supportHours: hours, deliveredRobuxClaim: claim.trim() || null, paymentMethods: pm, deliveryMethods: dm } });
      }}
    >
      <div className="field">
        <label htmlFor="hours">Horario de atención</label>
        <input id="hours" type="text" value={hours} onChange={(e) => setHours(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="claim">Robux entregados (vacío para ocultar)</label>
        <input id="claim" type="text" value={claim} onChange={(e) => setClaim(e.target.value)} />
        <p className="field__hint">Muéstralo solo si la cifra está confirmada.</p>
      </div>
      <fieldset className="field" style={{ border: 0, padding: 0 }}>
        <legend>Métodos de pago visibles</legend>
        {data.paymentMethods.map((p) => {
          const g = data.gateways?.find((x) => x.id === (p.id === "transferencia" || p.id === "binance" ? "manual" : p.id.replace(/^dlocalgo_.*/, "dlocalgo")));
          const status = !g ? "simulado" : !g.configured ? "sin credenciales" : !g.canCharge ? (g.realMoney ? "claves de producción bloqueadas (modo demo)" : "claves de prueba: no cobran con ventas reales") : g.realMoney ? "producción" : "sandbox";
          return (
            <label key={p.id} className="check"><input type="checkbox" checked={!!pm[p.id]} onChange={(e) => setPm({ ...pm, [p.id]: e.target.checked })} /> {p.name} <span className="field__hint">· {status}</span></label>
          );
        })}
      </fieldset>
      <fieldset className="field" style={{ border: 0, padding: 0 }}>
        <legend>Métodos de entrega visibles</legend>
        {data.deliveryMethods.map((m) => (
          <label key={m.id} className="check"><input type="checkbox" checked={!!dm[m.id]} onChange={(e) => setDm({ ...dm, [m.id]: e.target.checked })} /> {m.name}</label>
        ))}
      </fieldset>
      <button type="submit" className="btn btn--primary" style={{ marginTop: 20 }}>Guardar ajustes</button>
    </form>
  );
}

function FaqTab({ data, act }: { data: AdminData; act: Act }) {
  const [faqs, setFaqs] = useState(data.faqs);
  return (
    <form className="card panel" onSubmit={(e) => { e.preventDefault(); act({ action: "faqs", faqs }); }}>
      {faqs.map((f, i) => (
        <div key={f.id} style={{ paddingBottom: 20, marginBottom: 20, borderBottom: "1px solid var(--line)" }}>
          <div className="field">
            <label htmlFor={`q-${f.id}`}>Pregunta {i + 1}</label>
            <input id={`q-${f.id}`} type="text" value={f.q} onChange={(e) => setFaqs(faqs.map((x) => (x.id === f.id ? { ...x, q: e.target.value } : x)))} />
          </div>
          <div className="field">
            <label htmlFor={`a-${f.id}`}>Respuesta</label>
            <textarea id={`a-${f.id}`} value={f.a} onChange={(e) => setFaqs(faqs.map((x) => (x.id === f.id ? { ...x, a: e.target.value } : x)))} />
          </div>
        </div>
      ))}
      <button type="submit" className="btn btn--primary">Guardar preguntas</button>
    </form>
  );
}
