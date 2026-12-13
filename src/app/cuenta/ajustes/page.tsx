import { pageUser } from "@/server/auth";
import { SettingsForm } from "@/components/account/SettingsForm";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const u = await pageUser();
  return (
    <>
      <header className="page__head"><h1>Ajustes</h1></header>
      <section className="card acsec">
        <dl className="dl2">
          <div><dt>Correo</dt><dd>{u.email}</dd></div>
          <div><dt>Cuenta creada</dt><dd>{new Date(u.createdAt).toLocaleDateString("es-CO")}</dd></div>
        </dl>
        <SettingsForm />
        <p className="muted">Tu cuenta de Dussets es distinta de tu cuenta de Roblox. En cada compra eliges qué usuario de Roblox recibe.</p>
      </section>
    </>
  );
}
