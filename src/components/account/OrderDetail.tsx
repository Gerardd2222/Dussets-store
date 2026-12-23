"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import Link from "next/link";
import { Check, Coins, Copy, CreditCard, FileText, Loader2, PackageCheck, RefreshCw, Star, AlertTriangle } from "lucide-react";
import Image from "next/image";
import { apiFetch } from "@/features/store/StoreProvider";
import type { PublicOrderV2 } from "@/server/checkout";
import { FULFILLMENT_LABEL, PAYMENT_LABEL } from "@/server/domain/lifecycle";
import { formatRobux } from "@/server/domain/money";
import { Money } from "@/components/ui/Money";
import { StatusBadge, nextAction } from "./OrderBits";
import { openAssistant } from "@/components/assistant/events";
import { DiscordIcon } from "./SupportButtons";

const AREA: Record<string, string> = { order: "Pedido", payment: "Pago", fulfillment: "Entrega", refund: "Reembolso", reward: "Beneficio" };
const EVENT_TEXT: Record<string, string> = {
  created: "Pedido creado",
  attempt_created: "Intento de pago iniciado",
  pending: "Pago pendiente",
  paid: "Pago confirmado por el proveedor",
  chargeback: "Tu banco abrió una disputa por este pago",
  review: "En revisión de seguridad",
  failed: "Pago fallido",
  expired: "Pago vencido",
  amount_mismatch: "Aviso del proveedor con importe distinto: no se aceptó",
  duplicate_payment: "Se recibió un segundo pago: se reembolsa",
  queued: "Entrega en cola",
  in_progress: "En entrega",
  delivered: "Entregado",
  requires_action: "Requiere acción",
  cancelled: "Cancelado",
  requested: "Reembolso solicitado",
  refunded: "Reembolsado",
  cashback_available: "Cashback disponible",
  xp_available: "XP sumada",
};

/** Lo que escribió el equipo al empezar y al terminar la entrega de este producto. */
function deliveryNote(o: PublicOrderV2, lineId: string): string | null {
  const notes = o.history.filter((h) => h.area === "fulfillment" && h.lineId === lineId && h.actor === "admin" && h.note && (h.status === "in_progress" || h.status === "delivered"));
  return [...new Set(notes.map((h) => h.note!))].join("\n") || null;
}

function FixPass({ code, line }: { code: string; line: PublicOrderV2["lines"][number] }) {
  const router = useRouter();
  const [pass, setPass] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="fixpass"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setMsg(null);
        try {
          const v = await apiFetch<{ verificationId: string; status: string; problemText: string[] }>("/api/robux/verify", { recipientUserId: line.recipient.userId, net: line.robux!.net, pass: pass.trim() });
          if (v.status !== "valid") {
            setMsg(v.problemText.join(" "));
            return;
          }
          await apiFetch(`/api/orders/${code}/fix-pass`, { lineId: line.id, verificationId: v.verificationId });
          router.refresh();
        } catch (err) {
          setMsg((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <p>Tu pase cambió después del pago. Corrígelo (precio exacto {formatRobux(line.robux!.gross ?? 0)} R$) o pega otro pase tuyo. No se cobra otra vez.</p>
      <div className="fixpass__row">
        <input value={pass} onChange={(e) => setPass(e.target.value)} placeholder={`Enlace o número del pase (actual: ${line.robux!.passId})`} aria-label="Enlace o número del pase" required />
        <button className="btn btn--primary btn--sm" disabled={busy}>{busy ? <Loader2 size={14} className="spin" aria-hidden="true" /> : <RefreshCw size={14} aria-hidden="true" />} Verificar</button>
      </div>
      {msg && <p className="field__error" role="alert">{msg}</p>}
    </form>
  );
}

/** Después de comprar: a dónde escribir si hay dudas, con el código a mano. */
function DiscordHelp({ code, url }: { code: string; url: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <section className="card odsec ohelp" aria-labelledby="ohelp-t">
      <span className="ohelp__ic"><DiscordIcon size={22} /></span>
      <div className="ohelp__text">
        <h2 id="ohelp-t">¿Dudas con tu entrega? Escríbenos en Discord</h2>
        <p className="muted">Dinos tu código de pedido y te ayudamos. Nunca te pediremos tu contraseña ni códigos de Roblox.</p>
      </div>
      <div className="ohelp__actions">
        <button
          type="button"
          className="btn btn--secondary btn--sm"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(code);
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            } catch {}
          }}
        >
          {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />} <span aria-live="polite">{copied ? "Copiado" : code}</span>
        </button>
        <a className="ohelp__btn" href={url} target="_blank" rel="noopener noreferrer"><DiscordIcon size={16} /> Abrir Discord</a>
      </div>
    </section>
  );
}

function ReviewForm({ code }: { code: string }) {
  const router = useRouter();
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <form
      className="review-form"
      onSubmit={async (e) => {
        e.preventDefault();
        try {
          await apiFetch("/api/reviews", { orderCode: code, rating, comment });
          setMsg("Gracias. Tu reseña queda pendiente de moderación.");
          router.refresh();
        } catch (err) {
          setMsg((err as Error).message);
        }
      }}
    >
      <h3>¿Cómo te fue?</h3>
      <div className="stars-input" role="radiogroup" aria-label="Calificación">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} estrellas`} className={n <= rating ? "is-on" : ""} onClick={() => setRating(n)}>
            <Star size={20} aria-hidden="true" />
          </button>
        ))}
      </div>
      <textarea value={comment} onChange={(e) => setComment(e.target.value)} minLength={10} maxLength={280} required placeholder="Cuéntanos en pocas palabras" aria-label="Comentario" />
      <button className="btn btn--secondary btn--sm">Enviar reseña</button>
      {msg && <p className="muted" role="status">{msg}</p>}
    </form>
  );
}

export function OrderDetail({ order: o, discordUrl }: { order: PublicOrderV2; discordUrl?: string | null }) {
  const router = useRouter();
  const [paying, setPaying] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const canPay = o.payment === "pending" || o.payment === "failed" || o.payment === "expired";
  const a = o.accepted;

  const pay = async () => {
    setPaying(true);
    setErr(null);
    try {
      const d = await apiFetch<{ redirectUrl: string }>(`/api/orders/${o.code}/pay`, {});
      router.push(d.redirectUrl);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setPaying(false);
    }
  };

  return (
    <div className="odetail">
      <header className="odetail__head">
        <div>
          <h1>Pedido {o.code}</h1>
          <p className="muted">{new Date(o.createdAt).toLocaleString("es-CO")} {o.demo && <span className="tag tag--demo">Demo</span>}</p>
        </div>
        <StatusBadge status={o.status} review={o.transferInReview} />
      </header>

      <div className="odetail__grid">
        <section className="card odsec">
          <h2><CreditCard size={17} aria-hidden="true" /> Pago</h2>
          <p className="odsec__state">{PAYMENT_LABEL[o.payment]}</p>
          <dl className="dl2">
            <div><dt>Subtotal</dt><dd><Money minor={a.subtotalMinor} currency={o.currency} /></dd></div>
            {a.discountMinor > 0 && <div><dt>Descuento</dt><dd>−<Money minor={a.discountMinor} currency={o.currency} /></dd></div>}
            <div><dt>Cargo de {a.paymentMethodName}</dt><dd><Money minor={a.feeMinor} currency={o.currency} /></dd></div>
            {a.balanceAppliedMinor > 0 && <div><dt>Saldo usado</dt><dd>−<Money minor={a.balanceAppliedMinor} currency={o.currency} /></dd></div>}
            <div className="dl2__total"><dt>Total</dt><dd><Money minor={a.totalMinor} currency={o.currency} /></dd></div>
          </dl>
          {canPay && (
            <>
              <button type="button" className="btn btn--primary btn--block" onClick={pay} disabled={paying}>
                {paying ? <Loader2 size={16} className="spin" aria-hidden="true" /> : <CreditCard size={16} aria-hidden="true" />} {o.transferInReview ? "Ver mi transferencia" : o.payment === "pending" ? "Pagar ahora" : "Reintentar el pago"}
              </button>
              <p className="muted odsec__note">Retoma este mismo pedido: no se crea otro ni se cobra dos veces.{o.payment === "pending" ? ` Vence ${new Date(o.paymentExpiresAt).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" })}.` : ""}</p>
            </>
          )}
          {err && <p className="field__error" role="alert">{err}</p>}
          {!canPay && <Link href={`/cuenta/pedidos/${o.code}/comprobante`} className="btn btn--secondary btn--sm"><FileText size={14} aria-hidden="true" /> {o.signed ? "Ver comprobante firmado" : "Ver comprobante"}</Link>}
          {o.attempts.length > 0 && (
            <details className="odsec__attempts">
              <summary>Intentos de pago ({o.attempts.length})</summary>
              <ul>{o.attempts.map((t) => <li key={t.id}>{new Date(t.createdAt).toLocaleString("es-CO")} · {t.method} · {t.status}</li>)}</ul>
            </details>
          )}
        </section>

        <section className="card odsec">
          <h2><PackageCheck size={17} aria-hidden="true" /> Entrega</h2>
          <p className="odsec__state">{nextAction(o)}</p>
          <ul className="olines">
            {o.lines.map((l) => (
              <li key={l.id} className={`oline oline--${l.fulfillment}`}>
                <span className="oline__art">{l.image ? <Image src={l.image} alt="" width={48} height={48} /> : <Coins size={18} aria-hidden="true" />}</span>
                <span className="oline__main">
                  <strong>{l.quantity > 1 ? `${l.quantity} × ` : ""}{l.name}</strong>
                  <small className="muted">
                    Para @{l.recipient.username}
                    {l.robux?.method === "gamepass" ? ` · pase ${l.robux.passId} a ${formatRobux(l.robux.gross ?? 0)} R$` : ""}
                  </small>
                  {l.robux?.method === "gamepass" && l.fulfillment === "delivered" && (
                    <small className="muted">Compramos tu pase. Roblox puede mostrar los Robux como pendientes unos días.</small>
                  )}
                </span>
                <span className={`fbadge fbadge--${l.fulfillment}`}>{FULFILLMENT_LABEL[l.fulfillment]}</span>
                {l.fulfillment === "delivered" && deliveryNote(o, l.id) && (
                  <div className="oline__msg">
                    <strong>Mensaje de Dussets</strong>
                    <p>{deliveryNote(o, l.id)}</p>
                  </div>
                )}
                {l.fulfillment === "delivered" && !!l.photos?.length && (
                  <div className="oline__photos">
                    <small className="muted">Fotos de tu entrega</small>
                    <div className="dphotos">
                      {l.photos.map((p, i) => (
                        <a key={p.id} className="dphotos__item" href={`/api/orders/${o.code}/photos/${p.id}`} target="_blank" rel="noopener">
                          {/* Foto privada: necesita la sesión, por eso no usa next/image. */}
                          <img src={`/api/orders/${o.code}/photos/${p.id}`} alt={`Foto ${i + 1} de la entrega de ${l.name}`} loading="lazy" />
                        </a>
                      ))}
                    </div>
                  </div>
                )}
                {l.fulfillment === "requires_action" && l.robux?.method === "gamepass" && <FixPass code={o.code} line={l} />}
                {l.fulfillment === "requires_action" && !l.robux && (
                  <p className="oline__help"><AlertTriangle size={14} aria-hidden="true" /> Revisa el historial y escríbenos si necesitas ayuda.</p>
                )}
              </li>
            ))}
          </ul>
        </section>
      </div>

      {/* Solo después de pagar: antes distrae de terminar la compra. */}
      {discordUrl && (!canPay || o.transferInReview) && <DiscordHelp code={o.code} url={discordUrl} />}

      {o.rewards.length > 0 && (
        <section className="card odsec">
          <h2>Beneficios de este pedido</h2>
          <ul className="rewards">
            {o.rewards.map((r, i) => (
              <li key={i}>
                <span>{r.note}</span>
                <span className={`rstatus rstatus--${r.status}`}>{r.status === "pending" ? "Pendiente hasta la entrega" : r.status === "available" ? "Disponible" : "Anulado"}</span>
                <strong>{r.unit === "XP" ? `${r.amount > 0 ? "+" : ""}${r.amount} XP` : <Money minor={r.amount} currency={r.unit} />}</strong>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card odsec">
        <h2>Historial</h2>
        <ol className="timeline">
          {[...o.history].reverse().map((h, i) => (
            <li key={i}>
              <time>{new Date(h.at).toLocaleString("es-CO", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</time>
              <span className="timeline__area">{AREA[h.area] ?? h.area}</span>
              <span>
                {EVENT_TEXT[h.status] ?? h.status}
                {h.lineId && ` · ${o.lines.find((l) => l.id === h.lineId)?.name ?? ""}`}
                {h.note && <small className="muted"> — {h.note}</small>}
              </span>
            </li>
          ))}
        </ol>
      </section>

      {o.status === "delivered" && !o.reviewed && <section className="card odsec"><ReviewForm code={o.code} /></section>}

      <button type="button" className="link-btn" onClick={() => openAssistant(`Tengo una pregunta sobre mi pedido ${o.code}`)}>¿Algo no cuadra? Pregunta por este pedido</button>
    </div>
  );
}
