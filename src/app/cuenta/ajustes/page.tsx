import Link from "next/link";
import { contactEmail } from "@/server/guests";
import { pageUser } from "@/server/auth";
import { SettingsForm } from "@/components/account/SettingsForm";
import { SecurityForm } from "@/components/account/SecurityForm";
import { PrivacyForm } from "@/components/account/PrivacyForm";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const u = await pageUser();
  return (
    <>
      <header className="page__head"><h1>Ajustes</h1></header>
      <section className="card acsec">
        <dl className="dl2">
          <div><dt>Correo</dt><dd>{contactEmail(u)}</dd></div>
          <div><dt>Usuario</dt><dd>{u.username ? `@${u.username}` : "Sin usuario"}</dd></div>
          <div><dt>Cuenta creada</dt><dd>{new Date(u.createdAt).toLocaleDateString("es-CO")}</dd></div>
        </dl>
        <SettingsForm />
        <p className="muted">Tu cuenta de Dussets es distinta de tu cuenta de Roblox. En cada compra eliges qué usuario de Roblox recibe.</p>
      </section>
      <section className="card acsec">
        <h2 className="acsec__title">Seguridad</h2>
        {u.guest ? (
          <p className="muted">Compraste sin cuenta. Si quieres guardar tu saldo y tus beneficios, <Link href="/entrar?modo=registro&next=/cuenta" className="link">crea tu cuenta</Link>: tus pedidos pasan a ella.</p>
        ) : (
          <SecurityForm username={u.username ?? null} hasPassword={!!u.passwordHash} />
        )}
      </section>
      <section className="card acsec">
        <h2 className="acsec__title">Tus datos</h2>
        <PrivacyForm hasPassword={!!u.passwordHash} />
      </section>
    </>
  );
}
