"use client";

import Link from "next/link";
import Image from "next/image";
import { useState } from "react";
import { ChevronRight, Lock, MessageCircle, Minus, Plus, ShieldCheck, ShieldQuestion, Wallet, Gamepad2, Search, UserRound, PackageCheck, Repeat } from "lucide-react";
import type { PublicProduct, PublicGame } from "@/server/catalog";
import type { CurrencyCode } from "@/server/domain/money";
import { localMethodName } from "@/server/domain/dlocalFees";
import { ProductArt, AddButton, ProductCard } from "./ProductCard";
import { Money } from "@/components/ui/Money";
import { openAssistant } from "@/components/assistant/events";

const TYPE_LABEL: Record<PublicProduct["itemType"], string> = {
  gamepass: "Gamepass",
  consumable: "Consumible",
  game_currency: "Moneda del juego",
  permanent_fruit: "Fruta permanente",
  bundle: "Paquete",
  tradeable_item: "Objeto intercambiable",
  other: "Otro",
  unclassified: "Tipo por confirmar",
};

const DELIVERY_LABEL: Record<PublicProduct["deliveryKind"], string> = {
  unset: "Método de entrega en verificación",
  gift_in_game: "Regalo dentro del juego",
  trade: "Intercambio (trade) dentro del juego",
  manual_in_game: "Entrega manual dentro del juego",
};

export interface ProductDetailData {
  game: PublicGame;
  product: PublicProduct;
  detailImage: string | null;
  recommendations: PublicProduct[];
  paymentMethods: Array<{ id: string; name: string; currencies: string[] }>;
  commerceEnabled: boolean;
  supportHours: string;
}

function productFaq(p: PublicProduct, game: string) {
  return [
    {
      q: `¿Cómo recibo ${p.name}?`,
      a: p.deliveryVerified
        ? `${DELIVERY_LABEL[p.deliveryKind]} en ${game}. Nos das tu usuario de Roblox y una persona del equipo hace la entrega; el pedido guarda la evidencia.`
        : `La entrega de este producto todavía se está verificando en ${game}. Por eso aparece como «Entrega por verificar»: no lo vendemos con dinero real hasta confirmar un método de entrega.`,
    },
    { q: `¿Tengo que estar conectado en ${game}?`, a: p.requiresOnline ? "Sí: para la mayoría de entregas dentro del juego conviene estar conectado. Te avisamos en tu panel cuando toca." : "No hace falta estar conectado para este producto." },
    { q: "¿Lo puedo comprar más de una vez?", a: p.repeatable ? `Sí, hasta ${p.maxQuantity} por pedido.` : "Es una compra única por cuenta: si ya lo tienes, no se puede volver a recibir." },
    { q: "¿Hay algún cargo extra al pagar?", a: "Solo el cargo del método de pago, si tiene. Aparece en el resumen antes de confirmar y no se suma nada después." },
    { q: "¿Qué pasa si no me llega?", a: "Si no podemos entregarlo, el pedido se reembolsa al medio de pago original y se revierten los beneficios de esa compra." },
  ];
}

export function ProductDetail({ data, currency, inModal = false }: { data: ProductDetailData; currency: CurrencyCode; inModal?: boolean }) {
  const { game, product: p, detailImage, recommendations } = data;
  const [qty, setQty] = useState(1);
  const total = p.priceMinor != null ? p.priceMinor * qty : null;
  const methods = data.paymentMethods.filter((m) => m.currencies.includes(currency));
  const recs = recommendations.slice(0, 6);

  return (
    <div className={`pd ${inModal ? "pd--modal" : ""}`}>
      <nav aria-label="Migas de pan" className="crumbs">
        <Link href="/juegos">Juegos</Link>
        <ChevronRight size={14} aria-hidden="true" />
        <Link href={`/juegos/${game.slug}`}>{game.name}</Link>
        <ChevronRight size={14} aria-hidden="true" />
        <Link href={`/juegos/${game.slug}?cat=${p.category}`}>{p.categoryLabel}</Link>
      </nav>

      <div className="pd__top">
        <div className="pd__media">
          <ProductArt src={detailImage} alt={p.name} priority />
          <ul className="pd__trust">
            <li><Gamepad2 size={15} aria-hidden="true" /> Entrega dentro del juego</li>
            <li><Lock size={15} aria-hidden="true" /> Sin contraseña</li>
            <li><Wallet size={15} aria-hidden="true" /> Precio en tu moneda</li>
            <li><MessageCircle size={15} aria-hidden="true" /> Soporte en español</li>
          </ul>
        </div>

        <div className="pd__info">
          <div className="pd__tags">
            <span className="tag">{game.name}</span>
            <span className="tag">{p.categoryLabel}</span>
            <span className="tag">{TYPE_LABEL[p.itemType]}</span>
          </div>
          <h1 className="pd__name">{p.name}</h1>
          <p className="muted pd__sub">{p.categoryLabel} en {game.name}</p>

          <dl className="pd__facts">
            <div>
              <dt>Entrega</dt>
              <dd className={p.deliveryVerified ? "is-ok" : "is-warn"}>
                {p.deliveryVerified ? <ShieldCheck size={15} aria-hidden="true" /> : <ShieldQuestion size={15} aria-hidden="true" />}
                {p.deliveryVerified ? DELIVERY_LABEL[p.deliveryKind] : "Por verificar"}
              </dd>
            </div>
            <div>
              <dt>Compra</dt>
              <dd>{p.repeatable ? <><Repeat size={15} aria-hidden="true" /> Repetible</> : "Única por cuenta"}</dd>
            </div>
            {p.sold > 0 && (
              <div>
                <dt>Entregados</dt>
                <dd>{p.sold}</dd>
              </div>
            )}
          </dl>

          <div className="buybox">
            <div className="buybox__price">
              <strong><Money minor={p.priceMinor} currency={currency} fallback="Precio por definir" /></strong>
              {p.priceMinor != null && <span className="muted">{currency}</span>}
            </div>
            <p className={`buybox__state ${p.state === "available" ? "is-ok" : "is-off"}`}>
              {p.state === "available" ? "Disponible" : p.state === "no_price" ? `Sin precio en ${currency} todavía` : "No disponible"}
              {!data.commerceEnabled && p.state === "available" && <span className="tag tag--demo">Demo</span>}
            </p>
            <div className="buybox__row">
              {p.repeatable && p.state === "available" && (
                <div className="stepper stepper--lg" role="group" aria-label="Cantidad">
                  <button type="button" aria-label="Menos" disabled={qty <= 1} onClick={() => setQty((q) => Math.max(1, q - 1))}><Minus size={16} aria-hidden="true" /></button>
                  <span aria-live="polite">{qty}</span>
                  <button type="button" aria-label="Más" disabled={qty >= p.maxQuantity} onClick={() => setQty((q) => Math.min(p.maxQuantity, q + 1))}><Plus size={16} aria-hidden="true" /></button>
                </div>
              )}
              <AddButton product={p} currency={currency} quantity={qty} />
            </div>
            {total != null && qty > 1 && <p className="muted buybox__total">Total: <Money minor={total} currency={currency} /></p>}
            <p className="buybox__note">Precio del producto. El cargo del método de pago, si tiene, se muestra aparte antes de confirmar.</p>
            <div className="buybox__pay">
              <span className="muted">Pagas con</span>
              {methods.length ? methods.map((m) => <span key={m.id} className="paychip">{localMethodName(m.id, m.name, currency)}</span>) : <span className="muted">Paga en USDT con Binance desde cualquier país</span>}
            </div>
            <button type="button" className="buybox__help" onClick={() => openAssistant(`Tengo una duda sobre ${p.name} de ${game.name}`)}>
              <MessageCircle size={15} aria-hidden="true" /> ¿Dudas? Pregúntanos
            </button>
          </div>
        </div>
      </div>

      {recs.length > 0 && (
        <section className="pd__recs" aria-labelledby="recs-title">
          <div className="pd__recs-head">
            <div>
              <h2 id="recs-title">Completa tu equipo</h2>
              <p className="muted">Se suman al mismo pedido sin salir de aquí.</p>
            </div>
            <Link href={`/juegos/${game.slug}`} className="link">Ver todo {game.name}</Link>
          </div>
          <div className="recs-grid" role="list">
            {recs.map((r) => (
              <div role="listitem" key={r.key}><ProductCard product={r} currency={currency} /></div>
            ))}
          </div>
        </section>
      )}

      <section className="pd__block">
        <h2>Así te llega</h2>
        <ol className="steps3">
          <li><span className="steps3__icon"><Search size={18} aria-hidden="true" /></span><strong>Eliges y pagas</strong><p>Con los métodos de tu país. Ves el total antes de confirmar.</p></li>
          <li><span className="steps3__icon"><UserRound size={18} aria-hidden="true" /></span><strong>Pones tu usuario</strong><p>Te mostramos tu avatar para confirmar la cuenta. Nunca la contraseña.</p></li>
          <li><span className="steps3__icon"><PackageCheck size={18} aria-hidden="true" /></span><strong>Lo recibes</strong><p>Dentro de {game.name}. El pedido muestra cada paso; si no llega, se reembolsa.</p></li>
        </ol>
      </section>

      <section className="pd__block pd__split">
        <div>
          <h2>Sobre {p.name}</h2>
          {p.description ? <p>{p.description}</p> : <p>{p.name} es un producto de la categoría {p.categoryLabel.toLowerCase()} de {game.name}.</p>}
          <ul className="pd__reqs">
            <li><strong>Tipo:</strong> {TYPE_LABEL[p.itemType]}{p.robloxKind !== "unknown" ? ` (en Roblox: ${p.robloxKind === "gamepass" ? "pase" : "producto de desarrollador"})` : ""}</li>
            <li><strong>Requisitos:</strong> {p.recipientRequirements ?? "Tener una cuenta de Roblox que haya entrado al juego. Te confirmamos cualquier otro requisito antes de entregar."}</li>
            <li><strong>Duración y efecto:</strong> los define {game.name}; si el nombre indica un tiempo, es el que aplica el juego.</li>
            {p.priceInRobux != null && <li><strong>Precio oficial en Roblox:</strong> {p.priceInRobux.toLocaleString("es-CO")} R$</li>}
            {p.giftRobux != null && <li><strong>Costo al regalarlo:</strong> {p.giftRobux.toLocaleString("es-CO")} R$. Este juego cobra más por enviarlo como regalo, y el precio lo refleja.</li>}
          </ul>
        </div>
        <div>
          <h2>Preguntas frecuentes</h2>
          <div className="faq-list">
            {productFaq(p, game.name).map((f) => (
              <details key={f.q}>
                <summary>{f.q}</summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
          <p className="muted pd__support">
            Soporte: {data.supportHours}. <button type="button" className="link-btn" onClick={() => openAssistant()}>Abrir el asistente</button>
          </p>
        </div>
      </section>

      {p.state === "available" && (
        <div className="mbar" role="region" aria-label="Comprar">
          <div className="mbar__price">
            <small className="muted">{qty > 1 ? `${qty} × ` : ""}{p.name}</small>
            <strong><Money minor={total} currency={currency} /></strong>
          </div>
          <AddButton product={p} currency={currency} quantity={qty} />
        </div>
      )}
    </div>
  );
}

export function ProductImageThumb({ src, alt }: { src: string; alt: string }) {
  return <Image src={src} alt={alt} width={64} height={64} />;
}
