import type { Metadata } from "next";
import { Suspense } from "react";
import { ResetPasswordForm } from "@/components/account/LoginForm";
import { GameMosaic } from "@/components/ui/GameMosaic";

export const metadata: Metadata = { title: "Crear contraseña nueva", robots: { index: false }, referrer: "no-referrer" };

export default function ResetPage() {
  return (
    <div className="auth">
      <aside className="auth__art">
        <GameMosaic />
      </aside>
      <div className="auth__form">
        <Suspense>
          <ResetPasswordForm />
        </Suspense>
      </div>
    </div>
  );
}
