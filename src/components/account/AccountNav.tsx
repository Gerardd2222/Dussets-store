"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LayoutDashboard, Package, Wallet, Award, Settings, LogOut } from "lucide-react";
import { apiFetch, useStore } from "@/features/store/StoreProvider";

const ITEMS = [
  { href: "/cuenta", label: "Resumen", icon: LayoutDashboard },
  { href: "/cuenta/pedidos", label: "Pedidos", icon: Package },
  { href: "/cuenta/billetera", label: "Billetera", icon: Wallet },
  { href: "/cuenta/beneficios", label: "Beneficios", icon: Award },
  { href: "/cuenta/ajustes", label: "Ajustes", icon: Settings },
];

export function AccountNav({ email }: { email: string }) {
  const pathname = usePathname();
  const router = useRouter();
  const { refreshSession } = useStore();
  return (
    <nav className="acnav" aria-label="Tu cuenta">
      <p className="acnav__who"><span className="acnav__avatar" aria-hidden="true">{email[0]!.toUpperCase()}</span><span>{email}</span></p>
      <ul>
        {ITEMS.map(({ href, label, icon: Icon }) => {
          const on = href === "/cuenta" ? pathname === href : pathname.startsWith(href);
          return (
            <li key={href}>
              <Link href={href} aria-current={on ? "page" : undefined}><Icon size={16} aria-hidden="true" /> {label}</Link>
            </li>
          );
        })}
        <li>
          <button type="button" onClick={async () => { await apiFetch("/api/auth/logout", {}); await refreshSession(); router.push("/"); router.refresh(); }}>
            <LogOut size={16} aria-hidden="true" /> Salir
          </button>
        </li>
      </ul>
    </nav>
  );
}
