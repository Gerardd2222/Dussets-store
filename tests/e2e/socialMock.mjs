// Solo pruebas: responde como Google y Discord dentro del servidor de desarrollo, sin salir a internet.
// Se carga con NODE_OPTIONS="--import ./tests/e2e/socialMock.mjs". El «code» lleva la identidad que inventa la prueba.
import { createHash } from "node:crypto";
if (process.env.NODE_ENV === "production") throw new Error("socialMock es solo para pruebas");
const real = globalThis.fetch;
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const un = (s) => JSON.parse(Buffer.from(s, "base64url").toString());
globalThis.fetch = async (u, o) => {
  const url = String(u?.url ?? u);
  if (url === "https://oauth2.googleapis.com/token" || url === "https://discord.com/api/oauth2/token") {
    const f = new URLSearchParams(String(o.body));
    const c = un(f.get("code"));
    if (createHash("sha256").update(f.get("code_verifier") ?? "").digest("base64url") !== c.challenge) return Response.json({ error: "invalid_grant" }, { status: 400 });
    return Response.json({ access_token: b64(c.me), id_token: `x.${b64(c.me)}.y` });
  }
  if (url === "https://discord.com/api/users/@me") return Response.json(un(new Headers(o.headers).get("authorization").slice(7)));
  return real(u, o);
};
