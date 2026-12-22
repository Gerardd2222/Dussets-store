"use client";

import Link from "next/link";
import Image from "next/image";
import { useRef, useState } from "react";
import { Check, Plus, ShieldCheck } from "lucide-react";
import type { PublicProduct } from "@/server/catalog";
import { useStore } from "@/features/store/StoreProvider";
import { Money } from "@/components/ui/Money";
import type { CurrencyCode } from "@/server/domain/money";

/** Imagen del producto o, si falta el archivo, el marcador de Dussets (nunca una imagen inventada). */
export function ProductArt({ src, alt, size = 420, priority = false }: { src: string | null; alt: string; size?: number; priority?: boolean }) {
  if (!src) {
    return (
      <div className="art art--empty" role="img" aria-label={`${alt}: imagen pendiente`}>
        <svg viewBox="0 0 48 48" width="44" height="44" aria-hidden="true">
          <path d="M24 5 41 14.5v19L24 43 7 33.5v-19L24 5Z" fill="none" stroke="currentColor" strokeWidth="2" />
          <path d="M7 14.5 24 24l17-9.5M24 24v19" fill="none" stroke="currentColor" strokeWidth="2" />
        </svg>
        <span>Imagen pendiente</span>
      </div>
    );
  }
  return (
    <div className="art">
      <Image src={src} alt={alt} width={size} height={size} sizes="(max-width: 640px) 45vw, 240px" priority={priority} />
    </div>
  );
}

export function AddButton({ product, currency: serverCurrency, compact = false, quantity = 1, onAdded }: { product: PublicProduct; currency?: CurrencyCode; compact?: boolean; quantity?: number; onAdded?: () => void }) {
  const { addItem, currency: storeCurrency, toast, setCartOpen, cart } = useStore();
  const currency = serverCurrency ?? storeCurrency;
  const busy = useRef(false);
  const [done, setDone] = useState(false);
  const inCart = cart.find((l) => l.kind === "item" && l.productKey === product.key);
  const qty = inCart?.kind === "item" ? inCart.quantity : 0;
  const disabled = product.state !== "available" || (!product.repeatable && qty >= 1) || qty >= product.maxQuantity;

  const add = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    // Un doble clic no añade dos veces.
    if (busy.current || disabled) return;
    busy.current = true;
    const q = addItem(
      { productKey: product.key, gameSlug: product.gameSlug, name: product.name, image: product.image, maxQuantity: product.maxQuantity, shownUnitMinor: product.priceMinor, shownCurrency: currency },
      quantity,
    );
    setDone(true);
    toast(`${product.name} en tu carrito${q > 1 ? ` (${q})` : ""}`, { label: "Ver carrito", onClick: () => setCartOpen(true) });
    onAdded?.();
    window.setTimeout(() => {
      busy.current = false;
      setDone(false);
    }, 900);
  };

  const label =
    product.state === "no_price" ? "Sin precio" : product.state === "unavailable" ? "No disponible" : !product.repeatable && qty >= 1 ? "En tu carrito" : `Añadir ${product.name}`;

  if (compact) {
    return (
      <button type="button" className={`add-fab ${done ? "is-done" : ""}`} onClick={add} disabled={disabled} aria-label={label} title={label}>
        {done || (qty > 0 && !product.repeatable) ? <Check size={18} aria-hidden="true" /> : <Plus size={18} aria-hidden="true" />}
        {qty > 0 && product.repeatable && <span className="add-fab__qty" aria-hidden="true">{qty}</span>}
      </button>
    );
  }
  return (
    <button type="button" className="btn btn--primary btn--block" onClick={add} disabled={disabled}>
      {done ? <Check size={18} aria-hidden="true" /> : <Plus size={18} aria-hidden="true" />}
      {product.state === "available" ? (!product.repeatable && qty >= 1 ? "Ya está en tu carrito" : done ? "Añadido" : "Añadir al carrito") : label}
    </button>
  );
}

export function ProductCard({ product, currency: serverCurrency, priority = false }: { product: PublicProduct; currency?: CurrencyCode; priority?: boolean }) {
  const store = useStore();
  // Los precios vienen calculados por el servidor en esta moneda.
  const currency = serverCurrency ?? store.currency;
  return (
    <article className="pcard">
      <Link href={`/juegos/${product.gameSlug}/${product.slug}`} scroll={false} className="pcard__link" aria-label={`${product.name}, ${product.categoryLabel}`}>
        <ProductArt src={product.image} alt={product.name} priority={priority} />
        <span className="pcard__cat">{product.categoryLabel}</span>
      </Link>
      <div className="pcard__body">
        <h3 className="pcard__name">
          <Link href={`/juegos/${product.gameSlug}/${product.slug}`} scroll={false}>{product.name}</Link>
        </h3>
        <div className="pcard__meta">
          <strong className="pcard__price">
            <Money minor={product.priceMinor} currency={currency} fallback="Precio por definir" />
          </strong>
          <span className={`pcard__state ${product.state === "available" ? "" : "is-off"}`}>
            {product.state === "available" ? (product.deliveryVerified ? product.priceInRobux == null ? "Disponible" : <><ShieldCheck size={13} aria-hidden="true" /> Precio verificado</> : "Entrega por verificar") : product.state === "no_price" ? "Sin precio aún" : "No disponible"}
          </span>
        </div>
      </div>
      <AddButton product={product} currency={currency} compact />
    </article>
  );
}
