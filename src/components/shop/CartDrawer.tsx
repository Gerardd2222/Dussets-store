"use client";

import Link from "next/link";
import Image from "next/image";
import { Minus, Plus, Trash2, ShoppingBag, ArrowRight, Coins } from "lucide-react";
import { Dialog } from "@/components/ui/Dialog";
import { useStore } from "@/features/store/StoreProvider";
import { Money } from "@/components/ui/Money";
import { formatRobux } from "@/server/domain/money";

export function CartDrawer() {
  const { cart, cartOpen, setCartOpen, setQuantity, removeLine, currency, catalog, user } = useStore();
  const close = () => setCartOpen(false);
  // Estimado con los precios vistos al añadir; el total real lo da el servidor al cotizar.
  const comparable = cart.every((l) => l.shownCurrency === currency && (l.kind === "item" ? l.shownUnitMinor != null : l.shownTotalMinor != null));
  const estimate = cart.reduce((s, l) => s + (l.kind === "item" ? (l.shownUnitMinor ?? 0) * l.quantity : (l.shownTotalMinor ?? 0)), 0);

  return (
    <Dialog open={cartOpen} onClose={close} label="Tu carrito" variant="drawer">
      <div className="cart">
        <header className="cart__head">
          <h2>Tu carrito</h2>
          <span className="muted">{cart.length ? `${cart.length} ${cart.length === 1 ? "línea" : "líneas"}` : ""}</span>
        </header>

        {cart.length === 0 ? (
          <div className="cart__empty">
            <span className="cart__empty-icon" aria-hidden="true"><ShoppingBag size={26} /></span>
            <p><strong>Tu carrito está vacío</strong></p>
            <p className="muted">Elige un juego o compra Robux. Lo que añadas queda guardado en este navegador.</p>
            <Link href="/robux" className="btn btn--primary btn--block" onClick={close}>
              <Coins size={18} aria-hidden="true" /> Comprar Robux
            </Link>
            <p className="cart__label">Juegos del catálogo</p>
            <div className="cart__games">
              {catalog.games.slice(0, 6).map((g) => (
                <Link key={g.slug} href={`/juegos/${g.slug}`} onClick={close} className="cart__game">
                  {g.icon && <Image src={g.icon} alt="" width={56} height={56} />}
                  <span>{g.name}</span>
                </Link>
              ))}
            </div>
          </div>
        ) : (
          <>
            <ul className="cart__lines">
              {cart.map((l) => (
                <li key={l.id} className="cline">
                  <div className="cline__art">
                    {l.kind === "item" && l.image ? <Image src={l.image} alt="" width={64} height={64} /> : <Coins size={22} aria-hidden="true" />}
                  </div>
                  <div className="cline__body">
                    {l.kind === "item" ? (
                      <>
                        <Link href={`/juegos/${l.gameSlug}/${l.productKey.split("/")[1]}`} onClick={close} className="cline__name">{l.name}</Link>
                        <small className="muted">{catalog.games.find((g) => g.slug === l.gameSlug)?.name}</small>
                        <div className="cline__row">
                          {l.maxQuantity > 1 ? (
                            <div className="stepper" role="group" aria-label={`Cantidad de ${l.name}`}>
                              <button type="button" aria-label="Quitar uno" onClick={() => (l.quantity <= 1 ? removeLine(l.id) : setQuantity(l.id, l.quantity - 1))}>
                                <Minus size={14} aria-hidden="true" />
                              </button>
                              <span aria-live="polite">{l.quantity}</span>
                              <button type="button" aria-label="Añadir uno" disabled={l.quantity >= l.maxQuantity} onClick={() => setQuantity(l.id, l.quantity + 1)}>
                                <Plus size={14} aria-hidden="true" />
                              </button>
                            </div>
                          ) : (
                            <span className="muted cline__one">1 por cuenta</span>
                          )}
                          <strong>{l.shownCurrency === currency && l.shownUnitMinor != null ? <Money minor={l.shownUnitMinor * l.quantity} currency={currency} /> : "—"}</strong>
                        </div>
                      </>
                    ) : (
                      <>
                        <span className="cline__name">{formatRobux(l.net)} Robux · {l.method === "group" ? "Grupo" : "Gamepass"}</span>
                        <small className="muted">Para @{l.recipient.username}{l.passId ? ` · pase ${l.passId} (${formatRobux(l.gross ?? 0)} R$)` : ""}</small>
                        <div className="cline__row">
                          <small className="muted">{l.method === "gamepass" ? "Se vuelve a verificar al pagar" : "Requiere estar en el grupo"}</small>
                          <strong>{l.shownCurrency === currency && l.shownTotalMinor != null ? <Money minor={l.shownTotalMinor} currency={currency} /> : "—"}</strong>
                        </div>
                      </>
                    )}
                  </div>
                  <button type="button" className="icon-btn icon-btn--sm" aria-label={`Quitar ${l.kind === "item" ? l.name : "Robux"} del carrito`} onClick={() => removeLine(l.id)}>
                    <Trash2 size={15} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
            <footer className="cart__foot">
              <div className="cart__total">
                <span>Subtotal estimado</span>
                <strong>{comparable ? <Money minor={estimate} currency={currency} /> : "Se calcula al pagar"}</strong>
              </div>
              <p className="muted cart__note">El total final, con el cargo del método de pago, se calcula en el servidor antes de confirmar.</p>
              {user ? (
                <Link href="/checkout" className="btn btn--primary btn--block" onClick={close}>
                  Ir a pagar <ArrowRight size={17} className="arrow" aria-hidden="true" />
                </Link>
              ) : (
                <>
                  <Link href="/entrar?next=/checkout" className="btn btn--primary btn--block" onClick={close}>
                    Inicia sesión para pagar <ArrowRight size={17} className="arrow" aria-hidden="true" />
                  </Link>
                  <p className="muted cart__note">Tu carrito se guarda. ¿No tienes cuenta? <Link href="/entrar?modo=registro&next=/checkout" className="link" onClick={close}>Créala en un minuto</Link>.</p>
                </>
              )}
              <button type="button" className="btn btn--secondary btn--block" onClick={close}>Seguir comprando</button>
            </footer>
          </>
        )}
      </div>
    </Dialog>
  );
}
