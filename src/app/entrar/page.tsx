import type { Metadata } from "next";
import { Suspense } from "react";
import { ShieldCheck, Zap, Gift } from "lucide-react";
import { LoginForm } from "@/components/account/LoginForm";
import { GameMosaic } from "@/components/ui/GameMosaic";

export const metadata: Metadata = { title: "Entrar", robots: { index: false } };

export default function LoginPage() {
  return (
    <div className="auth">
      <aside className="auth__art">
        <GameMosaic />
        <div className="auth__pitch">
          <p className="eyebrow">Dussets Store</p>
          <h2>Robux e ítems de tus juegos favoritos</h2>
          <ul>
            <li><ShieldCheck size={18} aria-hidden="true" /> Nunca pedimos tu contraseña de Roblox</li>
            <li><Zap size={18} aria-hidden="true" /> Sigue cada pedido en tiempo real</li>
            <li><Gift size={18} aria-hidden="true" /> Gana saldo y sube de nivel con cada compra</li>
          </ul>
        </div>
      </aside>
      <div className="auth__form">
        <Suspense>
          <LoginForm />
        </Suspense>
      </div>
    </div>
  );
}
