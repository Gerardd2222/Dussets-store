import type { Metadata } from "next";
import Link from "next/link";
import { adminAccountRequired, isAdmin, isAdminAccount, sessionUser } from "@/server/security";
import { hasAdminTotp } from "@/server/adminAuth";
import { AdminLogin, AdminPanel } from "@/components/admin/AdminPanel";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Administración", robots: { index: false, follow: false } };

export default async function AdminPage() {
  const ok = await isAdmin();
  const required = adminAccountRequired();
  const u = required && !ok ? await sessionUser() : null;
  const enrolled = u && isAdminAccount(u) ? await hasAdminTotp(u.id) : false;
  return (
    <div className="page">
      <div className="wrap">
        <div className="page__head">
          <span className="eyebrow">Panel interno</span>
          <h1>Administración</h1>
          <p>Precios, pedidos, reseñas y ajustes sin tocar el código.</p>
        </div>
        {ok ? (
          <AdminPanel />
        ) : required && !u ? (
          // Paso 1: entrar con una de las cuentas de administración.
          <div className="card panel" style={{ maxWidth: 460 }}>
            <h2>Entra con tu cuenta</h2>
            <p className="muted">El panel solo se abre con una de las cuentas de administración, y después con el código de su app de autenticación.</p>
            <Link href="/entrar?next=/admin" className="btn btn--primary" style={{ marginTop: 16 }}>Entrar</Link>
          </div>
        ) : required && !isAdminAccount(u) ? (
          <div className="card panel" style={{ maxWidth: 460 }}>
            <h2>Sin acceso</h2>
            <p className="muted">Esta cuenta no es de administración.</p>
            <Link href="/" className="btn btn--secondary" style={{ marginTop: 16 }}>Volver a la tienda</Link>
          </div>
        ) : (
          // Paso 2: código de la app de autenticación (la primera vez, la clave del panel para registrarla).
          <AdminLogin mode={!required ? "token" : enrolled ? "otp" : "enroll"} />
        )}
      </div>
    </div>
  );
}
