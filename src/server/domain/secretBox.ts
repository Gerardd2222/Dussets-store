// Cifrado de secretos guardados en la base (AES-256-GCM). Si alguien copia la base, no puede leer
// los secretos de 2FA sin la clave del servidor.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

const keyFrom = (masterSecret: string, purpose: string) => createHash("sha256").update(`${masterSecret}:${purpose}`).digest();

export function seal(plain: string, masterSecret: string, purpose: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", keyFrom(masterSecret, purpose), iv);
  const enc = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return ["v1", iv.toString("base64url"), c.getAuthTag().toString("base64url"), enc.toString("base64url")].join(".");
}

export function open(sealed: string, masterSecret: string, purpose: string): string {
  const [v, iv, tag, data] = sealed.split(".");
  if (v !== "v1" || !iv || !tag || !data) throw new Error("Secreto con formato inválido");
  const d = createDecipheriv("aes-256-gcm", keyFrom(masterSecret, purpose), Buffer.from(iv, "base64url"));
  d.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([d.update(Buffer.from(data, "base64url")), d.final()]).toString("utf8");
}
