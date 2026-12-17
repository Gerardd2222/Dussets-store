// Quita la verificación en dos pasos de una cuenta de administración (p. ej. si perdió el celular).
// Esa persona volverá a registrar su app con la clave del panel. Ejecutar en el servidor:
//   pm2 stop dussets && node scripts/admin-2fa-reset.mjs correo@ejemplo.com && pm2 start dussets
import { readFileSync, writeFileSync, renameSync } from "node:fs";
const email = (process.argv[2] ?? "").trim().toLowerCase();
if (!email.includes("@")) {
  console.error("Uso: node scripts/admin-2fa-reset.mjs correo@ejemplo.com");
  process.exit(1);
}
const file = process.env.DATA_FILE ?? ".data/db.json";
const db = JSON.parse(readFileSync(file, "utf8"));
const u = db.users.find((x) => x.email.toLowerCase() === email);
if (!u) {
  console.error("No hay una cuenta con ese correo.");
  process.exit(1);
}
u.adminTotp = null;
u.adminTotpPending = null;
db.sessions = db.sessions.filter((s) => !(s.kind === "admin" && s.subject === u.id));
db.audit.unshift({ id: `reset-${Date.now()}`, at: new Date().toISOString(), actor: "servidor", action: "admin.2fa_reset", detail: u.id });
writeFileSync(`${file}.tmp`, JSON.stringify(db));
renameSync(`${file}.tmp`, file);
console.log(`Listo: ${email} volverá a registrar su app de autenticación la próxima vez que entre al panel.`);
