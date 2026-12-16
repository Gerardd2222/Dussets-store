// Entrada al panel en las pruebas: primero una cuenta de ADMIN_EMAILS, después la clave del panel.
// El servidor de pruebas se arranca con ADMIN_EMAILS=admin-e2e@test.dev,socio-e2e@test.dev
export const ADMIN_EMAILS = ["admin-e2e@test.dev", "socio-e2e@test.dev"];
const PASS = "Panel-Prueba-2026!";

export async function signInAccount(c, email) {
  const login = await c.call("/api/auth/login", { identifier: email, password: PASS });
  if (login.status === 200) return login;
  return c.call("/api/auth/register", { email, username: email.split("@")[0].replace(/[^a-z0-9]/gi, "_").slice(0, 20), password: PASS, acceptTerms: true });
}

/** Deja a `c` con sesión de administración. Devuelve la respuesta de /api/admin/session. */
export async function adminSignIn(c, token, email = ADMIN_EMAILS[0]) {
  const acc = await signInAccount(c, email);
  if (acc.status !== 200) throw new Error(`No se pudo entrar con la cuenta de administración: ${acc.status} ${acc.text}`);
  return c.call("/api/admin/session", { token });
}
