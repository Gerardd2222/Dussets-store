import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { mutateDb, readDb, type Db } from "./store.ts";

// Sesiones guardadas en el servidor: la cookie solo lleva un identificador aleatorio de 256 bits y
// aquí se guarda su SHA-256 (si se filtra la base, los identificadores no sirven). Cerrar sesión,
// cambiar o restablecer la contraseña las revoca de verdad, no solo en el navegador.

export type SessionKind = "user" | "admin";
export interface Session {
  idHash: string;
  kind: SessionKind;
  subject: string;
  createdAt: string;
  expiresAt: string;
}

const MAX_PER_SUBJECT = 20;
const hashId = (token: string) => createHash("sha256").update(token).digest("hex");
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

/** Nombre de la cookie: en producción con el prefijo __Host- (solo HTTPS, sin dominio, ruta /). */
export function cookieName(kind: SessionKind): string {
  const base = kind === "admin" ? "ds_admin" : "ds_session";
  return process.env.NODE_ENV === "production" ? `__Host-${base}` : base;
}

export function cookieOptions(kind: SessionKind, maxAgeSec: number) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: kind === "admin" ? ("strict" as const) : ("lax" as const),
    path: "/",
    maxAge: maxAgeSec,
  };
}

function prune(db: Db, kind: SessionKind, subject: string) {
  const now = Date.now();
  db.sessions = db.sessions.filter((s) => Date.parse(s.expiresAt) > now);
  const mine = db.sessions.filter((s) => s.kind === kind && s.subject === subject).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  if (mine.length >= MAX_PER_SUBJECT) {
    const drop = new Set(mine.slice(MAX_PER_SUBJECT - 1).map((s) => s.idHash));
    db.sessions = db.sessions.filter((s) => !drop.has(s.idHash));
  }
}

/** Crea la sesión dentro de una escritura ya abierta (para revocar y crear en el mismo paso). */
export function createSessionIn(db: Db, kind: SessionKind, subject: string, maxAgeSec: number): string {
  prune(db, kind, subject);
  const token = randomBytes(32).toString("base64url");
  const now = Date.now();
  db.sessions.push({ idHash: hashId(token), kind, subject, createdAt: new Date(now).toISOString(), expiresAt: new Date(now + maxAgeSec * 1000).toISOString() });
  return token;
}

export async function createSession(kind: SessionKind, subject: string, maxAgeSec: number): Promise<string> {
  return mutateDb((db) => createSessionIn(db, kind, subject, maxAgeSec));
}

export async function readSession(kind: SessionKind, token: string | undefined | null): Promise<Session | null> {
  if (!token || !TOKEN.test(token)) return null;
  const db = await readDb();
  const h = hashId(token);
  const s = db.sessions.find((x) => x.idHash === h && x.kind === kind);
  return s && Date.parse(s.expiresAt) > Date.now() ? s : null;
}

export async function revokeSession(token: string | undefined | null): Promise<void> {
  if (!token || !TOKEN.test(token)) return;
  const h = hashId(token);
  await mutateDb((db) => {
    db.sessions = db.sessions.filter((s) => s.idHash !== h);
  });
}

/** Cierra todas las sesiones de alguien, salvo (opcional) la actual. */
export function revokeAllIn(db: Db, kind: SessionKind, subject: string, exceptToken?: string | null): void {
  const keep = exceptToken ? hashId(exceptToken) : null;
  db.sessions = db.sessions.filter((s) => !(s.kind === kind && s.subject === subject && s.idHash !== keep));
}
