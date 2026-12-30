"use client";

import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, ArrowRight, Check, Coins, Loader2, Lock, RefreshCw } from "lucide-react";
import { RobloxAvatar, RobloxUserLookup } from "@/components/roblox/RobloxUserLookup";
import { apiFetch, useStore, type CartLine } from "@/features/store/StoreProvider";
import { LoginForm } from "@/components/account/LoginForm";
import { EMPTY_SIGNATURE, SignatureBox, signatureReady, type SignatureValue } from "./SignatureBox";
import { Money } from "@/components/ui/Money";
import { formatRobux } from "@/server/domain/money";
import { countStep, timeZone } from "@/lib/visits";
import type { Quote } from "@/server/store";

type Recipient = { userId: number; username: string; displayName: string; avatarUrl: string | null; mode: "live" | "mock" };

function toQuoteLine(l: CartLine) {
  return l.kind === "item"
    ? { kind: "item" as const, productKey: l.productKey, quantity: l.quantity }
    : { kind: "robux" as const, net: l.net, method: l.method, recipientUsername: l.recipient.username, passId: l.passId, verificationId: l.verificationId };
}

/** "¿Tienes un código?": aplica el código de un amigo antes de la primera compra y recalcula. */
function FriendCode({ onApplied }: { onApplied: () => void }) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  if (!open) return <button type="button" className="link-btn co__code-link" onClick={() => setOpen(true)}>¿Tienes un código de amigo?</button>;
  return (
    <form
      className="co__code"
      onSubmit={async (e) => {
        e.preventDefault();
        setMsg(null);
        try {
          await apiFetch("/api/referrals/apply", { code });
          onApplied();
        } catch (err) {
          setMsg((err as Error).message);
        }
      }}
    >
      <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="CÓDIGO" maxLength={16} required aria-label="Código de amigo" />
      <button className="btn btn--secondary btn--sm">Aplicar</button>
      {msg && <p className="field__error" role="alert">{msg}</p>}
    </form>
  );
}

/** Código promocional (p. ej. DUSSETSCHRISTMAS): se manda con la cotización y el servidor lo valida. */
function PromoCode({ applied, error, onApply, onRemove }: { applied: string | null; error: string | null; onApply: (code: string) => void; onRemove: () => void }) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  if (applied) {
    return (
      <p className="co__code-link">
        Código <strong>{applied}</strong> aplicado · <button type="button" className="link-btn" onClick={onRemove}>Quitar</button>
      </p>
    );
  }
  if (!open && !error) return <button type="button" className="link-btn co__code-link" onClick={() => setOpen(true)}>¿Tienes un código de descuento?</button>;
  return (
    <form className="co__code" onSubmit={(e) => { e.preventDefault(); if (code.trim()) onApply(code.trim().toUpperCase()); }}>
      <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/\s+/g, ""))} placeholder="CÓDIGO" maxLength={30} required aria-label="Código de descuento" />
      <button className="btn btn--secondary btn--sm">Aplicar</button>
      {error && <p className="field__error" role="alert">{error}</p>}
    </form>
  );
}

export function CheckoutFlow() {
  const router = useRouter();
  const { user, sessionLoaded, cart, currency, country, removeLine, clearCart, ready, catalog, setCurrency } = useStore();
  const paused = catalog.settings.paymentsPaused;
  const hasItems = cart.some((l) => l.kind === "item");
  const [itemRecipientName, setItemRecipientName] = useState("");
  const [itemRecipient, setItemRecipient] = useState<Recipient | null>(null);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteErr, setQuoteErr] = useState<{ message: string; lineKey?: string; verification?: boolean } | null>(null);
  const [loadingQuote, setLoadingQuote] = useState(false);
  const [method, setMethod] = useState<string | null>(null);
  const [useBalance, setUseBalance] = useState(false);
  const [terms, setTerms] = useState(false);
  const [signature, setSignature] = useState<SignatureValue>(EMPTY_SIGNATURE);
  const [placing, setPlacing] = useState(false);
  const [placeErr, setPlaceErr] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  // Una clave por cotización: reintentar el botón no crea otro pedido.
  const idem = useRef<string>("");
  const [promo, setPromo] = useState<string | null>(null);
  const [promoErr, setPromoErr] = useState<string | null>(null);

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);

  // «Llegó al pago»: abrió esta página con algo en el carrito.
  const hasCart = ready && cart.length > 0;
  useEffect(() => {
    if (hasCart) countStep("checkout");
  }, [hasCart]);

  const askOtherMethod = () => {
    countStep("help");
    const what = (quote?.lines ?? []).map((l) => `${l.quantity > 1 ? `${l.quantity} × ` : ""}${l.name}`).join(", ").slice(0, 200);
    const from = currency === "MXN" ? "Soy de México. " : currency === "ARS" ? "Soy de Argentina. " : "Soy de (tu país). ";
    window.dispatchEvent(new CustomEvent("ds:assistant", { detail: { human: true, question: `Hola. ${from}Quiero comprar ${what} y no uso Binance. Me gustaría pagar con: ` } }));
  };

  const lines = useMemo(() => cart.map(toQuoteLine), [cart]);
  const canQuote = !!user && cart.length > 0 && (!hasItems || !!itemRecipient);

  const requestQuote = useCallback(async () => {
    if (!canQuote) return;
    setLoadingQuote(true);
    setQuoteErr(null);
    try {
      const d = await apiFetch<{ quote: Quote }>("/api/checkout/quote", { currency, country, itemRecipient: itemRecipient?.username ?? null, lines, promoCode: promo });
      setQuote(d.quote);
      idem.current = crypto.randomUUID();
      const firstAvailable = d.quote.methods.find((m) => m.available);
      setMethod((m) => (m && d.quote.methods.some((x) => x.method === m && x.available) ? m : (firstAvailable?.method ?? null)));
    } catch (e) {
      const data = (e as Error & { data?: { error?: string; productKey?: string } }).data;
      // Un código no válido no bloquea la compra: se avisa y se cotiza sin él.
      if (data?.error === "promoCode" && promo) {
        setPromoErr((e as Error).message);
        setPromo(null);
        return;
      }
      setQuote(null);
      setQuoteErr({ message: (e as Error).message, lineKey: data?.productKey, verification: data?.error?.startsWith("verification") });
    } finally {
      setLoadingQuote(false);
    }
  }, [canQuote, currency, country, itemRecipient, lines, promo]);

  useEffect(() => {
    void requestQuote();
  }, [requestQuote]);

  const expired = quote ? Date.parse(quote.expiresAt) <= now : false;
  const fee = quote?.methods.find((m) => m.method === method);
  const base = quote ? quote.subtotalMinor - quote.discountMinor : 0;
  const balanceUse = quote && useBalance ? Math.min(quote.balanceAvailableMinor, base + (fee?.feeMinor ?? 0)) : 0;
  const total = quote && fee ? base + fee.feeMinor - balanceUse : null;

  const unsigned = !!fee?.needsSignature && !signatureReady(signature);

  const place = async () => {
    if (!quote || !method) return;
    setPlacing(true);
    setPlaceErr(null);
    try {
      const d = await apiFetch<{ code: string; redirectUrl: string }>("/api/checkout/order", { quoteId: quote.id, paymentMethod: method, useBalance, acceptTerms: terms, tz: timeZone(), idempotencyKey: idem.current, signature: fee?.needsSignature ? { ...signature, name: signature.name.trim() } : null });
      clearCart();
      router.push(d.redirectUrl);
    } catch (e) {
      setPlaceErr((e as Error).message);
      const code = (e as Error & { data?: { error?: string } }).data?.error;
      if (code === "quote_expired" || code === "pass_changed") void requestQuote();
    } finally {
      setPlacing(false);
    }
  };

  if (!ready || !sessionLoaded) return <p className="muted"><Loader2 size={16} className="spin" aria-hidden="true" /> Cargando…</p>;

  if (cart.length === 0) {
    return (
      <div className="empty-state">
        <strong>Tu carrito está vacío</strong>
        <p className="muted">Elige productos de un juego o compra Robux.</p>
        <div className="btn-row"><Link href="/juegos" className="btn btn--secondary">Ver juegos</Link><Link href="/robux" className="btn btn--primary">Comprar Robux</Link></div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="checkout-login card">
        <h2>¿A dónde te avisamos?</h2>
        <p className="muted">No necesitas registrarte: con tu correo guardamos el pedido y te enviamos un enlace para seguirlo. Tu carrito se conserva.</p>
        <LoginForm compact guest={!cart.some((l) => (l.kind as string) === "membership")} onDone={() => {}} />
      </div>
    );
  }

  if (paused) {
    return (
      <div className="empty-state" role="status">
        <strong>Pagos en pausa</strong>
        <p className="muted">{paused} Tu carrito queda guardado.</p>
        <div className="btn-row"><Link href="/soporte" className="btn btn--secondary">Hablar con soporte</Link></div>
      </div>
    );
  }

  return (
    <div className="co">
      <div className="co__main">
        {hasItems && (
          <section className="card co__sec">
            <h2>¿Qué cuenta de Roblox recibe los ítems?</h2>
            {itemRecipient ? (
              <div className="rcp rcp--chosen">
                <RobloxAvatar r={itemRecipient} size={48} />
                <div><strong>{itemRecipient.displayName}</strong><span className="muted">@{itemRecipient.username}</span></div>
                <button type="button" className="btn btn--secondary btn--sm" onClick={() => { setItemRecipient(null); setQuote(null); }}>Cambiar</button>
              </div>
            ) : (
              <RobloxUserLookup
                label="Usuario de Roblox"
                initial={itemRecipientName}
                onConfirm={(r) => { setItemRecipientName(r.username); setItemRecipient(r); setQuoteErr(null); }}
              />
            )}
            <p className="muted co__hint">Mientras escribes te mostramos la foto de perfil para que confirmes la cuenta. Nunca pedimos la contraseña.</p>
          </section>
        )}

        <section className="card co__sec">
          <div className="co__sec-head">
            <h2>Tu pedido</h2>
            {quote && !expired && <span className="muted">Precios válidos {Math.max(0, Math.ceil((Date.parse(quote.expiresAt) - now) / 60000))} min</span>}
          </div>
          {loadingQuote && <p className="muted"><Loader2 size={16} className="spin" aria-hidden="true" /> Calculando el total en el servidor…</p>}
          {quoteErr && (
            <div className="notice notice--bad" role="alert">
              <AlertTriangle size={16} aria-hidden="true" /> {quoteErr.message}
              {quoteErr.verification && <> <Link href="/robux" className="link">Volver a verificar el pase</Link></>}
              {quoteErr.lineKey && (
                <button type="button" className="link-btn" onClick={() => { const l = cart.find((x) => x.kind === "item" && x.productKey === quoteErr.lineKey); if (l) removeLine(l.id); }}>
                  Quitarlo del carrito
                </button>
              )}
            </div>
          )}
          <ul className="co__lines">
            {(quote?.lines ?? []).map((l) => (
              <li key={l.id}>
                <span className="co__art">{l.image ? <Image src={l.image} alt="" width={52} height={52} /> : <Coins size={20} aria-hidden="true" />}</span>
                <span className="co__what">
                  <strong>{l.quantity > 1 ? `${l.quantity} × ` : ""}{l.name}</strong>
                  <small className="muted">
                    Para @{l.recipient.username}
                    {l.robux?.method === "gamepass" && l.robux.passId ? ` · pase ${l.robux.passId} a ${formatRobux(l.robux.gross ?? 0)} R$ (verificado)` : ""}
                  </small>
                </span>
                <strong><Money minor={l.totalMinor} currency={quote!.currency} /></strong>
              </li>
            ))}
          </ul>
          {!quote && !loadingQuote && !quoteErr && hasItems && !itemRecipient && <p className="muted">Indica la cuenta que recibe los ítems para calcular el total.</p>}
        </section>

        {quote && (
          <section className="card co__sec">
            <h2>Método de pago</h2>
            <div className="paymethods" role="radiogroup" aria-label="Método de pago">
              {quote.methods.map((m) => (
                <label key={m.method} className={`paym ${m.available ? "" : "is-off"} ${method === m.method ? "is-on" : ""}`}>
                  <input type="radio" name="pm" disabled={!m.available} checked={method === m.method} onChange={() => setMethod(m.method)} />
                  <span className="paym__name">
                    <strong>{m.name}</strong>
                    <small className="muted">{m.available ? (m.feeMinor ? <>Cargo <Money minor={m.feeMinor} currency={quote.currency} /></> : "Sin cargo adicional") : m.reason}</small>
                  </span>
                  {m.available && <span className="paym__total"><Money minor={m.totalMinor} currency={quote.currency} /></span>}
                </label>
              ))}
            </div>
            {!quote.methods.some((m) => m.available) && (
              <div className="co__nopay">
                <p className="muted co__hint">
                  {currency === "USDT" ? "Ahora mismo no hay un medio de pago activo. Escríbenos por el chat y te ayudamos." : `Por ahora no hay un medio de pago activo en ${currency}. Puedes pagar en USDT con Binance desde cualquier país.`}
                </p>
                {currency !== "USDT" && <button type="button" className="btn btn--secondary btn--sm" onClick={() => setCurrency("USDT")}>Ver el total en USDT</button>}
              </div>
            )}
            {currency !== "COP" && <button type="button" className="link-btn" onClick={askOtherMethod}>¿No usas Binance? Escríbenos</button>}
            {!catalog.commerceEnabled && <p className="muted co__hint">Modo de prueba: no se cobra dinero real.</p>}
          </section>
        )}
        {quote && fee?.needsSignature && <SignatureBox value={signature} onChange={setSignature} />}
      </div>

      <aside className="co__side">
        <div className="card co__sum">
          <h2>Resumen</h2>
          {quote ? (
            <>
              {!quote.discountMinor && <FriendCode onApplied={requestQuote} />}
              <PromoCode applied={quote.promoCode ?? null} error={promoErr} onApply={(c) => { setPromoErr(null); setPromo(c); }} onRemove={() => { setPromo(null); setPromoErr(null); }} />
              {promo && quote.discountReason && quote.discountReason !== "promo" && <p className="muted co__hint">Ya tienes un descuento igual o mayor; el código queda para otra compra.</p>}
              <dl>
                <div><dt>Subtotal</dt><dd><Money minor={quote.subtotalMinor} currency={quote.currency} /></dd></div>
                <div><dt>Descuento{quote.discountReason === "referral" ? " de amigo" : quote.discountReason === "member_welcome" ? " de bienvenida Plus" : quote.discountReason === "promo" ? ` (${quote.promoCode})` : ""}</dt><dd>{quote.discountMinor ? <>−<Money minor={quote.discountMinor} currency={quote.currency} /></> : "—"}</dd></div>
                <div><dt>Cargo del método</dt><dd>{fee ? <Money minor={fee.feeMinor} currency={quote.currency} /> : "—"}</dd></div>
                {quote.balanceAvailableMinor > 0 && (
                  <div className="co__balance">
                    <dt>
                      <label><input type="checkbox" checked={useBalance} onChange={(e) => setUseBalance(e.target.checked)} /> Usar saldo (<Money minor={quote.balanceAvailableMinor} currency={quote.currency} />)</label>
                    </dt>
                    <dd>{balanceUse ? <>−<Money minor={balanceUse} currency={quote.currency} /></> : "—"}</dd>
                  </div>
                )}
                <div className="co__total"><dt>Total ({quote.currency})</dt><dd>{total != null ? <Money minor={total} currency={quote.currency} /> : "—"}</dd></div>
              </dl>
              <p className="muted co__hint">Destinatarios: {[...new Set(quote.lines.map((l) => "@" + l.recipient.username))].join(", ")}</p>
              <label className="check-row">
                <input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} />
                <span>Acepto los <Link href="/terminos" className="link" target="_blank">términos</Link>, la <Link href="/reembolsos" className="link" target="_blank">política de reembolsos</Link> y el <Link href="/privacidad" className="link" target="_blank">tratamiento de mis datos</Link>, y entiendo que pagado no significa entregado: cada producto tiene su propio estado de entrega.</span>
              </label>
              {expired ? (
                <button type="button" className="btn btn--secondary btn--block" onClick={requestQuote}><RefreshCw size={16} aria-hidden="true" /> Actualizar precios</button>
              ) : (
                <button type="button" className="btn btn--primary btn--block" disabled={!terms || !method || placing || total == null || unsigned} onClick={place}>
                  {placing ? <Loader2 size={16} className="spin" aria-hidden="true" /> : <Lock size={16} aria-hidden="true" />} Pagar {total != null ? <Money minor={total} currency={quote.currency} /> : ""}
                </button>
              )}
              {!terms && !expired && !unsigned && <p className="muted co__hint">Acepta los términos para continuar.</p>}
              {unsigned && !expired && <p className="muted co__hint">Falta el nombre y apellido del titular y marcar la casilla.</p>}
              {placeErr && <p className="field__error" role="alert">{placeErr}</p>}
              <p className="muted co__hint"><Check size={13} aria-hidden="true" /> Guardamos una copia de lo que aceptas. El total lo calcula el servidor.</p>
            </>
          ) : (
            <p className="muted">El total aparece cuando el servidor termina de calcularlo.</p>
          )}
        </div>
        <Link href="/juegos" className="link co__more">Seguir comprando <ArrowRight size={14} aria-hidden="true" /></Link>
      </aside>
    </div>
  );
}
