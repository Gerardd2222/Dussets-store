import { quoteOptionsFor } from "./robuxStore.ts";
import "server-only";
import { z } from "zod";
import { mutateDb, newId, readDb, audit, type PassVerification, type RobloxRecipient } from "./store.ts";
import { DomainError } from "./errors.ts";
import { roblox, RobloxUnavailable, type UniversePass } from "./roblox/gateway.ts";
import { evaluatePass, parsePassId, PROBLEM_TEXT, ROBLOX_USERNAME, type GameAccess, type PassProblem } from "./domain/passRules.ts";
import { grossPassPrice, PASS_POLICY_2026, quoteRobux, robuxForBudget, type RobuxMethod } from "./domain/robux.ts";
import type { CurrencyCode } from "./domain/money.ts";

export const ROBLOX_UNAVAILABLE_TEXT: Record<RobloxUnavailable["reason"], string> = {
  rate_limited: "Roblox está limitando las consultas. Espera unos segundos y vuelve a intentarlo; tus datos se conservan.",
  timeout: "Roblox tardó demasiado en responder. Vuelve a intentarlo.",
  upstream: "Roblox devolvió un error temporal. Vuelve a intentarlo en un momento.",
  network: "No pudimos conectar con Roblox. Vuelve a intentarlo.",
};

function wrap(e: unknown): never {
  if (e instanceof RobloxUnavailable) {
    throw new DomainError("roblox_unavailable", ROBLOX_UNAVAILABLE_TEXT[e.reason], 503, { retryAfter: e.retryAfterSec });
  }
  throw e;
}

// ---------- Calculadora ----------

export const calcSchema = z.object({
  method: z.enum(["group", "gamepass"]),
  currency: z.string(),
  by: z.enum(["robux", "budget"]),
  value: z.number().int().positive().max(1_000_000_000_000),
});

export async function calculate(input: z.infer<typeof calcSchema>, userId: string | null = null) {
  const db = await readDb();
  const opts = quoteOptionsFor(db, userId);
  const pricing = db.settings.robuxPricing[input.currency as CurrencyCode];
  if (!pricing) throw new DomainError("currency", "Aún no hay precio de Robux en esa moneda.", 409);
  if (input.by === "robux") {
    try {
      return { ok: true as const, quote: quoteRobux(input.value, input.method, pricing, PASS_POLICY_2026, opts), limits: { min: pricing.min, max: pricing.max } };
    } catch (e) {
      throw new DomainError("amount", (e as Error).message, 422);
    }
  }
  const q = robuxForBudget(input.value, input.method, pricing, opts);
  if (!q) throw new DomainError("budget", "Ese presupuesto no alcanza el mínimo de Robux.", 422, { min: pricing.min });
  return { ok: true as const, quote: q, limits: { min: pricing.min, max: pricing.max } };
}

// ---------- Cuenta destinataria ----------

export const recipientSchema = z.object({ username: z.string().trim().regex(ROBLOX_USERNAME, "Escribe un usuario de Roblox válido (3 a 20 letras o números, un guion bajo como máximo).") });

export async function lookupRecipient(username: string): Promise<RobloxRecipient & { mode: "live" | "mock" }> {
  try {
    const gw = roblox();
    const u = await gw.findUserByUsername(username);
    if (!u) throw new DomainError("not_found", "No encontramos ese usuario en Roblox. Revisa cómo se escribe.", 404);
    // La foto se sirve desde /api/roblox/avatar (nuestro dominio); en simulación es un avatar generado.
    const hasPhoto = gw.mode === "mock" ? true : !!(await gw.avatarUrl(u.userId).catch(() => null));
    const avatarUrl = hasPhoto ? `/api/roblox/avatar/${u.userId}` : null;
    return { userId: u.userId, username: u.username, displayName: u.displayName, avatarUrl, mode: gw.mode };
  } catch (e) {
    return wrap(e);
  }
}

// ---------- Búsqueda de pases ----------

export interface PassCandidate {
  passId: number;
  name: string;
  universeId: number;
  experienceName: string;
  priceInRobux: number | null;
  isForSale: boolean;
  problems: PassProblem[];
  problemText: string[];
  /** Ícono servido por la tienda y enlace directo a la página de ventas del pase en el Creator Hub. */
  iconUrl: string;
  salesUrl: string;
  /** Edad mínima del juego (16 = «16+»). */
  minimumAge?: number | null;
}

const MAX_EXPERIENCES = 100;

/** Pases públicos del destinatario, recorriendo sus experiencias con paginación. No elige por nombre. */
export async function findPasses(recipientUserId: number, net: number) {
  const required = grossPassPrice(net);
  const gw = roblox();
  const out: PassCandidate[] = [];
  let experiences = 0;
  try {
    let cursor: string | undefined;
    do {
      const page = await gw.listExperiences(recipientUserId, cursor);
      for (const exp of page.items) {
        if (++experiences > MAX_EXPERIENCES) break;
        let token: string | undefined;
        do {
          const pp = await gw.listPasses(exp.universeId, token);
          for (const p of pp.items) out.push(candidate(p, exp.universeId, exp.name, recipientUserId, required));
          token = pp.next ?? undefined;
        } while (token);
      }
      cursor = page.next ?? undefined;
    } while (cursor && experiences <= MAX_EXPERIENCES);
  } catch (e) {
    return wrap(e);
  }
  // Edad de los juegos que tienen pases de la persona (si Roblox no responde, no se bloquea).
  const games = [...new Set(out.filter((p) => !p.problems.includes("group_owned") && !p.problems.includes("not_owner")).map((p) => p.universeId))].slice(0, 10);
  const ages = new Map(await Promise.all(games.map(async (id) => [id, await gw.gameAge(id).catch(() => null)] as const)));
  for (const p of out) {
    const age = ages.get(p.universeId);
    if (!age) continue;
    p.minimumAge = age.rated ? age.minimumAge : null;
    const extra: PassProblem | null = !age.rated ? "not_rated" : age.minimumAge >= 18 ? "adults_only" : null;
    if (extra) { p.problems.push(extra); p.problemText.push(PROBLEM_TEXT[extra]); }
  }
  // Primero los que cumplen; luego por cercanía al precio requerido.
  out.sort((a, b) => a.problems.length - b.problems.length || Math.abs((a.priceInRobux ?? 0) - required) - Math.abs((b.priceInRobux ?? 0) - required));
  return { required, policy: PASS_POLICY_2026, experiences: Math.min(experiences, MAX_EXPERIENCES), passes: out, mode: gw.mode };
}

function candidate(p: UniversePass, universeId: number, experienceName: string, userId: number, required: number): PassCandidate {
  const ev = evaluatePass(
    { passId: p.passId, name: p.name, productType: "Game Pass", isForSale: p.isForSale, priceInRobux: p.priceInRobux, creatorType: p.creatorType, creatorTargetId: p.creatorId, creatorName: "", universeId, experienceName, iconImageUrl: null },
    userId,
    required,
  );
  return { passId: p.passId, name: p.name, universeId, experienceName, priceInRobux: p.priceInRobux, isForSale: p.isForSale, problems: ev.problems, problemText: ev.problems.map((x) => PROBLEM_TEXT[x]), iconUrl: passIconPath(p.passId), salesUrl: passSalesUrl(universeId, p.passId) };
}

// ---------- Verificación (siempre consulta de nuevo a Roblox) ----------

export const verifySchema = z.object({
  recipientUserId: z.number().int().positive(),
  net: z.number().int().positive(),
  pass: z.union([z.number().int().positive(), z.string().trim().min(1).max(300)]),
  universeId: z.number().int().positive().optional(),
});

export interface VerificationResult {
  verificationId: string;
  status: "valid" | "invalid";
  problems: PassProblem[];
  problemText: string[];
  required: number;
  observed: number | null;
  pass: { passId: number; name: string; universeId: number | null; experienceName: string | null; iconUrl: string | null; creatorName: string; minimumAge: number | null };
  recipient: { userId: number; username: string; displayName: string };
  managedPricing: "unverified";
  expiresAt: string;
  policyId: string;
  mode: "live" | "mock";
  editUrl: string;
}

/** URL documentada por Roblox para llegar a la experiencia; el resto del camino se explica en pasos. */
export const CREATOR_DASHBOARD_URL = "https://create.roblox.com/dashboard/creations";

/** Página de ventas (precio) del pase en el Creator Hub. Sin experiencia conocida, el panel general. */
export function passSalesUrl(universeId: number | null | undefined, passId: number): string {
  return universeId ? `https://create.roblox.com/dashboard/creations/experiences/${universeId}/passes/${passId}/sales` : CREATOR_DASHBOARD_URL;
}
/** Ícono del pase servido por la tienda (la política de seguridad no permite imágenes de Roblox directas). */
export const passIconPath = (passId: number) => `/api/roblox/pass-icon/${passId}`;

/** Busca el juego del pase entre los PÚBLICOS de la persona. Si no está, el juego es privado (o el pase es de otro). */
async function gameOfPass(userId: number, passId: number, hint: number | null): Promise<GameAccess & { universeId: number | null; name: string | null }> {
  const gw = roblox();
  const games = [];
  let cursor: string | undefined;
  do {
    const page = await gw.listExperiences(userId, cursor);
    games.push(...page.items);
    cursor = page.next ?? undefined;
  } while (cursor && games.length < MAX_EXPERIENCES);
  games.sort((a, b) => Number(b.universeId === hint) - Number(a.universeId === hint));
  for (const e of games.slice(0, MAX_EXPERIENCES)) {
    let token: string | undefined;
    do {
      const pp = await gw.listPasses(e.universeId, token);
      if (pp.items.some((p) => p.passId === passId)) return { isPublic: true, universeId: e.universeId, name: e.name, age: await gw.gameAge(e.universeId).catch(() => null) };
      token = pp.next ?? undefined;
    } while (token);
  }
  return { isPublic: false, universeId: null, name: null, age: null };
}

export async function verifyPass(userId: string, input: z.infer<typeof verifySchema>): Promise<VerificationResult> {
  const passId = typeof input.pass === "number" ? input.pass : parsePassId(input.pass);
  if (!passId) throw new DomainError("pass", "Pega el enlace del pase (roblox.com/game-pass/…) o su número.", 422);
  const db0 = await readDb();
  const pricing = db0.settings.robuxPricing.COP;
  if (pricing && (input.net < pricing.min || input.net > pricing.max)) throw new DomainError("amount", "Cantidad fuera de los límites.", 422);
  const required = grossPassPrice(input.net);
  const gw = roblox();
  let facts;
  let recipient;
  let experienceName: string | null = null;
  let universeId: number | null = input.universeId ?? null;
  let iconUrl: string | null = null;
  let access: GameAccess | undefined;
  try {
    // El destinatario se vuelve a leer por id estable: si la cuenta cambió o se eliminó, no se verifica.
    recipient = await gw.getUser(input.recipientUserId);
    if (!recipient || recipient.isBanned) throw new DomainError("recipient", "La cuenta destinataria ya no está disponible en Roblox.", 409);
    facts = await gw.getPass(passId);
    if (!facts) throw new DomainError("pass_not_found", "Roblox no encontró ese pase. Revisa el enlace o crea el pase y vuelve a verificar.", 404);
    if (facts.creatorType === "User" && facts.creatorTargetId === recipient.userId) {
      const g = await gameOfPass(recipient.userId, passId, universeId);
      access = { isPublic: g.isPublic, age: g.age };
      universeId = g.universeId ?? universeId;
      experienceName = g.name;
    }
    iconUrl = ((await gw.passIconUrl(passId).catch(() => null)) || gw.mode === "mock") ? passIconPath(passId) : null;
  } catch (e) {
    if (e instanceof DomainError) throw e;
    return wrap(e);
  }
  const ev = evaluatePass({ ...facts, universeId, experienceName, iconImageUrl: iconUrl, access }, recipient.userId, required);
  const now = Date.now();
  const v: PassVerification = {
    id: newId("pv_"),
    userId,
    recipientUserId: recipient.userId,
    passId,
    passName: facts.name,
    universeId,
    experienceName,
    iconUrl,
    net: input.net,
    requiredGross: required,
    observedGross: facts.priceInRobux,
    policyId: PASS_POLICY_2026.id,
    status: ev.ok ? "valid" : "invalid",
    problems: ev.problems,
    verifiedAt: new Date(now).toISOString(),
    expiresAt: new Date(now + db0.settings.verificationTtlMinutes * 60_000).toISOString(),
    consumedByOrderId: null,
  };
  await mutateDb((db) => {
    db.verifications.unshift(v);
    // Limpieza: se conservan las recientes y las usadas por pedidos.
    db.verifications = db.verifications.filter((x) => x.consumedByOrderId || Date.parse(x.expiresAt) > now - 86_400_000).slice(0, 5000);
    audit(db, userId, "pass.verify", `${passId} ${v.status} req ${required} obs ${facts.priceInRobux}`);
  });
  return {
    verificationId: v.id,
    status: v.status,
    problems: ev.problems,
    problemText: ev.problems.map((p) => PROBLEM_TEXT[p]),
    required,
    observed: facts.priceInRobux,
    pass: { passId, name: facts.name, universeId, experienceName, iconUrl, creatorName: facts.creatorName, minimumAge: access?.age?.rated ? access.age.minimumAge : null },
    recipient: { userId: recipient.userId, username: recipient.username, displayName: recipient.displayName },
    managedPricing: "unverified",
    expiresAt: v.expiresAt,
    policyId: v.policyId,
    mode: gw.mode,
    editUrl: passSalesUrl(universeId, passId),
  };
}

/**
 * Comprueba que una verificación sigue sirviendo para esta línea: misma cuenta Dussets, destinatario,
 * pase, cantidad y política; válida y sin vencer; no consumida por otro pedido.
 */
export function assertVerificationUsable(
  v: PassVerification | undefined,
  expect: { userId: string; recipientUserId: number; passId: number; net: number; method: RobuxMethod },
): PassVerification {
  if (expect.method !== "gamepass") throw new DomainError("verification", "Solo Gamepass usa verificación de pase.", 422);
  if (!v) throw new DomainError("verification", "Falta verificar el pase.", 409);
  if (v.userId !== expect.userId) throw new DomainError("verification", "Esa verificación no es tuya.", 403);
  if (v.status !== "valid") throw new DomainError("verification", "El pase no pasó la verificación.", 409);
  if (Date.parse(v.expiresAt) < Date.now()) throw new DomainError("verification_expired", "La verificación venció. Vuelve a verificar el pase.", 409);
  if (v.recipientUserId !== expect.recipientUserId || v.passId !== expect.passId) throw new DomainError("verification", "Cambiaste el destinatario o el pase: vuelve a verificar.", 409);
  if (v.net !== expect.net || v.requiredGross !== grossPassPrice(expect.net) || v.policyId !== PASS_POLICY_2026.id) {
    throw new DomainError("verification", "Cambió la cantidad o la política de reparto: vuelve a verificar.", 409);
  }
  if (v.consumedByOrderId) throw new DomainError("verification", "Esa verificación ya se usó en otro pedido.", 409);
  return v;
}

/** Nueva lectura en vivo justo antes de pagar o de entregar. Devuelve los problemas actuales. */
export async function recheckPass(recipientUserId: number, passId: number, net: number): Promise<{ ok: boolean; problems: PassProblem[]; observed: number | null }> {
  const gw = roblox();
  try {
    const facts = await gw.getPass(passId);
    if (!facts) return { ok: false, problems: ["not_a_pass"], observed: null };
    const mine = facts.creatorType === "User" && facts.creatorTargetId === recipientUserId;
    const access = mine ? await gameOfPass(recipientUserId, passId, null) : undefined;
    const ev = evaluatePass({ ...facts, universeId: null, experienceName: null, iconImageUrl: null, access }, recipientUserId, grossPassPrice(net));
    return { ok: ev.ok, problems: ev.problems, observed: facts.priceInRobux };
  } catch (e) {
    return wrap(e);
  }
}
