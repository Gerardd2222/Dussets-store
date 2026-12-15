"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeftRight, ChevronRight, Crown, Gamepad2, Gift, HelpCircle, LogIn, MessageCircle, Package, Settings, Star, Swords, Wallet } from "lucide-react";
import { Dialog } from "@/components/ui/Dialog";
import { RobuxIcon } from "@/components/ui/RobuxIcon";
import { useStore } from "@/features/store/StoreProvider";
import { DiscordIcon } from "@/components/account/SupportButtons";

type Item = { href?: string; onClick?: () => void; icon: React.ReactNode; title: string; sub: string; needsAccount?: boolean; external?: boolean };

/**
 * Menú lateral de Dussets: todo el sitio a un toque, agrupado por lo que la persona quiere hacer.
 * En computador complementa la barra de arriba; en el celular es la navegación principal.
 */
export function SideMenu({ open, onClose, onGames, supportHours, children }: { open: boolean; onClose: () => void; onGames: () => void; supportHours: string; children?: React.ReactNode }) {
  const { user, catalog } = useStore();
  const discord = catalog.settings.community?.discordUrl ?? null;
  const pathname = usePathname();
  const groups: Array<{ title: string; items: Item[] }> = [
    {
      title: "Comprar",
      items: [
        { href: "/robux", icon: <RobuxIcon size={18} />, title: "Robux", sub: "Por Gamepass o Grupo, pase verificado" },
        { onClick: onGames, icon: <Gamepad2 size={18} />, title: "Ítems de juegos", sub: "Gamepasses, frutas y boosts" },
        { href: "/juegos/blox-fruits", icon: <Swords size={18} />, title: "Blox Fruits", sub: "Frutas, pases y más" },
      ],
    },
    {
      title: "Comunidad",
      items: [
        { href: "/resenas", icon: <Star size={18} />, title: "Reseñas", sub: "Opiniones y compras verificadas" },
        { href: "/cuenta/referidos", icon: <Gift size={18} />, title: "Invita amigos", sub: "Gana saldo con sus compras", needsAccount: true },
        { href: "/plus", icon: <Crown size={18} />, title: "Dussets Plus", sub: "Precio rebajado y más saldo" },
      ],
    },
    {
      title: "Tu cuenta",
      items: [
        { href: "/cuenta/pedidos", icon: <Package size={18} />, title: "Mis pedidos", sub: "Estado, pagos pendientes y entregas", needsAccount: true },
        { href: "/cuenta/transacciones", icon: <ArrowLeftRight size={18} />, title: "Transacciones", sub: "Pagos, reembolsos y saldo", needsAccount: true },
        { href: "/cuenta/billetera", icon: <Wallet size={18} />, title: "Billetera", sub: "Tu saldo y tu nivel", needsAccount: true },
        { href: "/cuenta/ajustes", icon: <Settings size={18} />, title: "Ajustes", sub: "Usuario, contraseña y moneda", needsAccount: true },
      ],
    },
    {
      title: "Ayuda",
      items: [
        { href: "/ayuda", icon: <HelpCircle size={18} />, title: "Centro de ayuda", sub: "Guías paso a paso" },
        { onClick: () => window.dispatchEvent(new CustomEvent("ds:assistant", { detail: { tab: "mensajes", human: !!user } })), icon: <MessageCircle size={18} />, title: "Hablar con soporte", sub: /24 horas/i.test(supportHours) ? "Una persona real · 24/7" : supportHours },
        { href: "/soporte", icon: <HelpCircle size={18} />, title: "Todas las formas de contacto", sub: "Chat, Discord y guías" },
        ...(discord ? [{ href: discord, external: true, icon: <DiscordIcon size={18} />, title: "Únete al Discord", sub: "Comunidad, sorteos y novedades" }] : []),
      ],
    },
  ];

  const go = (it: Item) => {
    onClose();
    it.onClick?.();
  };

  return (
    <Dialog open={open} onClose={onClose} label="Menú" variant="drawer" className="smenu">
      <div className="smenu__in">
        <div className="smenu__brand">DUSSETS <small>STORE</small></div>
        {user ? (
          <Link href="/cuenta" className="smenu__me" onClick={onClose}>
            <span className="smenu__av" aria-hidden="true">{(user.username ?? user.email)[0]!.toUpperCase()}</span>
            <span><strong>{user.username ? `@${user.username}` : user.email}</strong><small>Ver mi cuenta</small></span>
            <ChevronRight size={16} aria-hidden="true" />
          </Link>
        ) : (
          <Link href={`/entrar?next=${encodeURIComponent(pathname)}`} className="smenu__me" onClick={onClose}>
            <span className="smenu__av" aria-hidden="true"><LogIn size={16} /></span>
            <span><strong>Entrar o crear cuenta</strong><small>Para comprar y ver tus pedidos</small></span>
            <ChevronRight size={16} aria-hidden="true" />
          </Link>
        )}
        {groups.map((g) => (
          <section key={g.title} className="smenu__group">
            <h3>{g.title}</h3>
            <ul>
              {g.items.map((it) => {
                const href = it.needsAccount && !user ? `/entrar?next=${encodeURIComponent(it.href ?? "/")}` : it.href;
                const body = (
                  <>
                    <span className="smenu__ico" aria-hidden="true">{it.icon}</span>
                    <span className="smenu__txt"><strong>{it.title}</strong><small>{it.sub}</small></span>
                    <ChevronRight size={15} aria-hidden="true" className="smenu__chev" />
                  </>
                );
                return (
                  <li key={it.title}>
                    {href && it.external ? (
                      <a href={href} target="_blank" rel="noopener noreferrer" onClick={onClose}>{body}</a>
                    ) : href ? (
                      <Link href={href} className={pathname === it.href ? "is-on" : ""} aria-current={pathname === it.href ? "page" : undefined} onClick={onClose}>{body}</Link>
                    ) : (
                      <button type="button" onClick={() => go(it)}>{body}</button>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        {children && <div className="smenu__prefs">{children}</div>}
      </div>
    </Dialog>
  );
}
