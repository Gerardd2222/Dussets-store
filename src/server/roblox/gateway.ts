import "server-only";
import type { GameAge, PassFacts } from "../domain/passRules.ts";

// Adaptador de Roblox. Solo lectura de APIs públicas, sin credenciales y desde el servidor.
// Endpoints comprobados con respuestas reales el 2026-12-13:
//   POST users.roblox.com/v1/usernames/users              -> id, name, displayName
//   GET  users.roblox.com/v1/users/{id}                   -> name, displayName, isBanned
//   GET  thumbnails.roblox.com/v1/users/avatar-headshot   -> imageUrl
//   GET  games.roblox.com/v2/users/{id}/games             -> experiencias públicas (paginado por cursor)
//   GET  apis.roblox.com/game-passes/v1/universes/{u}/game-passes?passView=Full -> pases (paginado por token)
//   GET  apis.roblox.com/game-passes/v1/game-passes/{id}/product-info -> tipo, dueño, precio, venta
//   GET  thumbnails.roblox.com/v1/game-passes             -> icono del pase
//   GET  groups.roblox.com/v2/users/{id}/groups/roles     -> grupos de una persona (sin fecha de ingreso)
//   GET  groups.roblox.com/v1/groups/{id}/users           -> miembros del grupo (paginado por cursor)
// Única excepción con credencial (opcional, ROBLOX_OPEN_CLOUD_KEY): la fecha de ingreso al grupo.
//   GET  apis.roblox.com/cloud/v2/groups/{id}/memberships -> createTime
// Managed Pricing (precio regional) NO es legible con estas APIs: se trata como "no verificable".

export class RobloxUnavailable extends Error {
  constructor(public reason: "rate_limited" | "timeout" | "upstream" | "network", public retryAfterSec: number | null = null) {
    super(`Roblox no disponible: ${reason}`);
  }
}

export interface RobloxUser {
  userId: number;
  username: string;
  displayName: string;
  isBanned: boolean;
}

export interface Experience {
  universeId: number;
  name: string;
}

export interface UniversePass {
  passId: number;
  name: string;
  isForSale: boolean;
  priceInRobux: number | null;
  creatorType: string;
  creatorId: number;
}

export interface RobloxGateway {
  readonly mode: "live" | "mock";
  findUserByUsername(username: string): Promise<RobloxUser | null>;
  getUser(userId: number): Promise<RobloxUser | null>;
  avatarUrl(userId: number): Promise<string | null>;
  listExperiences(userId: number, cursor?: string): Promise<{ items: Experience[]; next: string | null }>;
  listPasses(universeId: number, pageToken?: string): Promise<{ items: UniversePass[]; next: string | null }>;
  getPass(passId: number): Promise<Omit<PassFacts, "universeId" | "experienceName" | "iconImageUrl"> | null>;
  passIconUrl(passId: number): Promise<string | null>;
  /** Edad mínima del juego según su cuestionario. */
  gameAge(universeId: number): Promise<GameAge | null>;
  /** joinedAt: fecha exacta de ingreso, o null si Roblox no la da (sin clave de Open Cloud). */
  groupMembership(groupId: number, userId: number): Promise<{ member: boolean; joinedAt: string | null }>;
  listGroupMembers(groupId: number): Promise<number[]>;
}

// ---------- Caché acotada en memoria ----------

class TtlCache {
  private map = new Map<string, { at: number; value: unknown }>();
  constructor(private max: number, private ttlMs: number) {}
  get<T>(key: string): T | undefined {
    const e = this.map.get(key);
    if (!e) return undefined;
    if (Date.now() - e.at > this.ttlMs) {
      this.map.delete(key);
      return undefined;
    }
    return e.value as T;
  }
  set(key: string, value: unknown): void {
    if (this.map.size >= this.max) this.map.delete(this.map.keys().next().value!);
    this.map.set(key, { at: Date.now(), value });
  }
}

// ---------- Implementación real ----------

class LiveGateway implements RobloxGateway {
  readonly mode = "live" as const;
  // Usuarios y avatares cambian poco: 10 min. Pases NO se cachean para la verificación (precio en vivo).
  private cache = new TtlCache(500, 10 * 60_000);
  private cooldownUntil = 0;

  private async request<T>(url: string, init?: RequestInit): Promise<T | null> {
    if (Date.now() < this.cooldownUntil) {
      throw new RobloxUnavailable("rate_limited", Math.ceil((this.cooldownUntil - Date.now()) / 1000));
    }
    let res: Response;
    try {
      res = await fetch(url, { ...init, signal: AbortSignal.timeout(8000), headers: { accept: "application/json", ...(init?.headers ?? {}) }, cache: "no-store" });
    } catch (e) {
      throw new RobloxUnavailable((e as Error).name === "TimeoutError" ? "timeout" : "network");
    }
    if (res.status === 429) {
      const retry = Number(res.headers.get("retry-after")) || 30;
      this.cooldownUntil = Date.now() + retry * 1000;
      throw new RobloxUnavailable("rate_limited", retry);
    }
    if (res.status === 404 || res.status === 400) return null;
    if (!res.ok) throw new RobloxUnavailable("upstream");
    return (await res.json()) as T;
  }

  async findUserByUsername(username: string) {
    const key = `u:${username.toLowerCase()}`;
    const hit = this.cache.get<RobloxUser | null>(key);
    if (hit !== undefined) return hit;
    const d = await this.request<{ data: Array<{ id: number; name: string; displayName: string }> }>("https://users.roblox.com/v1/usernames/users", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ usernames: [username], excludeBannedUsers: true }),
    });
    const u = d?.data?.[0];
    const out = u ? { userId: u.id, username: u.name, displayName: u.displayName, isBanned: false } : null;
    this.cache.set(key, out);
    return out;
  }

  async getUser(userId: number) {
    const d = await this.request<{ id: number; name: string; displayName: string; isBanned: boolean }>(`https://users.roblox.com/v1/users/${userId}`);
    return d ? { userId: d.id, username: d.name, displayName: d.displayName, isBanned: d.isBanned } : null;
  }

  async avatarUrl(userId: number) {
    const key = `a:${userId}`;
    const hit = this.cache.get<string | null>(key);
    if (hit !== undefined) return hit;
    const d = await this.request<{ data: Array<{ state: string; imageUrl: string }> }>(
      `https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${userId}&size=150x150&format=Png&isCircular=false`,
    );
    const url = d?.data?.[0]?.state === "Completed" ? d.data[0].imageUrl : null;
    this.cache.set(key, url);
    return url;
  }

  async listExperiences(userId: number, cursor?: string) {
    const d = await this.request<{ nextPageCursor: string | null; data: Array<{ id: number; name: string }> }>(
      `https://games.roblox.com/v2/users/${userId}/games?accessFilter=Public&limit=50&sortOrder=Asc${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
    );
    return { items: (d?.data ?? []).map((g) => ({ universeId: g.id, name: g.name })), next: d?.nextPageCursor ?? null };
  }

  async listPasses(universeId: number, pageToken?: string) {
    const d = await this.request<{
      nextPageToken: string | null;
      gamePasses: Array<{ id: number; name: string; isForSale: boolean; price: number | null; creator: { creatorType: string; creatorId: number } }>;
    }>(`https://apis.roblox.com/game-passes/v1/universes/${universeId}/game-passes?passView=Full&pageSize=100${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ""}`);
    return {
      items: (d?.gamePasses ?? []).map((p) => ({
        passId: p.id,
        name: p.name,
        isForSale: !!p.isForSale,
        priceInRobux: p.price ?? null,
        creatorType: p.creator?.creatorType ?? "",
        creatorId: p.creator?.creatorId ?? 0,
      })),
      next: d?.nextPageToken || null,
    };
  }

  async getPass(passId: number) {
    const d = await this.request<{
      TargetId: number;
      ProductType: string;
      Name: string;
      IsForSale: boolean;
      PriceInRobux: number | null;
      Creator: { Name: string; CreatorType: string; CreatorTargetId: number };
    }>(`https://apis.roblox.com/game-passes/v1/game-passes/${passId}/product-info`);
    if (!d) return null;
    return {
      passId: d.TargetId,
      name: d.Name,
      productType: d.ProductType,
      isForSale: !!d.IsForSale,
      priceInRobux: d.PriceInRobux ?? null,
      creatorType: d.Creator?.CreatorType ?? "",
      creatorTargetId: d.Creator?.CreatorTargetId ?? 0,
      creatorName: d.Creator?.Name ?? "",
    };
  }

  async passIconUrl(passId: number) {
    const key = `p:${passId}`;
    const hit = this.cache.get<string | null>(key);
    if (hit !== undefined) return hit;
    const d = await this.request<{ data: Array<{ state: string; imageUrl: string }> }>(
      `https://thumbnails.roblox.com/v1/game-passes?gamePassIds=${passId}&size=150x150&format=Png&isCircular=false`,
    );
    const url = d?.data?.[0]?.state === "Completed" ? d.data[0].imageUrl : null;
    this.cache.set(key, url);
    return url;
  }

  async gameAge(universeId: number): Promise<GameAge | null> {
    // API pública que usa la página del juego. Sin cuestionario responde contentMaturity "unrated".
    const d = await this.request<{ ageRecommendationDetails?: { summary?: { ageRecommendation?: { minimumAge?: number; contentMaturity?: string } } } }>(
      "https://apis.roblox.com/experience-guidelines-api/experience-guidelines/get-age-recommendation",
      { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ universeId: String(universeId) }) },
    );
    const a = d?.ageRecommendationDetails?.summary?.ageRecommendation;
    return a?.contentMaturity && typeof a.minimumAge === "number" ? { rated: a.contentMaturity !== "unrated", minimumAge: a.minimumAge } : null;
  }

  async groupMembership(groupId: number, userId: number) {
    const key = process.env.ROBLOX_OPEN_CLOUD_KEY?.trim();
    if (key) {
      try {
        const d = await this.request<{ groupMemberships?: Array<{ user: string; createTime: string }> }>(
          `https://apis.roblox.com/cloud/v2/groups/${groupId}/memberships?maxPageSize=10&filter=${encodeURIComponent(`user == 'users/${userId}'`)}`,
          { headers: { "x-api-key": key } },
        );
        // Solo vale una respuesta sobre esta misma persona; si no aparece, se confirma con la API pública.
        const m = d?.groupMemberships?.find((x) => x.user === `users/${userId}`);
        if (m && Number.isFinite(Date.parse(m.createTime))) return { member: true, joinedAt: m.createTime };
      } catch (e) {
        if (e instanceof RobloxUnavailable && e.reason === "rate_limited") throw e;
        console.error("[roblox] la clave de Open Cloud no funcionó: se usa la API pública");
      }
    }
    const d = await this.request<{ data: Array<{ group: { id: number } }> }>(`https://groups.roblox.com/v2/users/${userId}/groups/roles`);
    return { member: !!d?.data?.some((x) => x.group.id === groupId), joinedAt: null };
  }

  async listGroupMembers(groupId: number) {
    const ids: number[] = [];
    let cursor: string | null = null;
    for (let page = 0; page < 100; page++) {
      const d: { data: Array<{ user: { userId: number } }>; nextPageCursor: string | null } | null = await this.request(
        `https://groups.roblox.com/v1/groups/${groupId}/users?limit=100&sortOrder=Asc${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
      );
      if (!d) throw new RobloxUnavailable("upstream");
      ids.push(...d.data.map((x) => x.user.userId));
      cursor = d.nextPageCursor;
      if (!cursor) return ids;
    }
    // Lista incompleta: no sirve para saber quién salió del grupo.
    throw new RobloxUnavailable("upstream");
  }
}
// ---------- Simulación (ROBLOX_GATEWAY=mock) ----------
// Para pruebas y demostraciones sin cuenta de Roblox. Todo lo que devuelve se marca en la interfaz como
// simulación. Usuarios disponibles: demo_cliente (pase de 9 R$ que el cliente "edita"), demo_listo,
// demo_sinpase, demo_grupo, demo_noventa, demo_limite (429), demo_caido (error de Roblox).

interface MockPass extends UniversePass {
  universeId: number;
  privateGame?: boolean;
  /** Cambio de precio pendiente de propagarse: Roblox lo refleja tras `propagateAfter` lecturas. */
  pendingPrice?: { price: number; readsLeft: number };
}

const MOCK_USERS: Record<string, { userId: number; displayName: string }> = {
  demo_cliente: { userId: 9_000_001, displayName: "Cliente Demo" },
  demo_listo: { userId: 9_000_002, displayName: "Pase Listo" },
  demo_sinpase: { userId: 9_000_003, displayName: "Sin Pase" },
  demo_grupo: { userId: 9_000_004, displayName: "Pase de Grupo" },
  demo_noventa: { userId: 9_000_005, displayName: "Fuera de Venta" },
  demo_limite: { userId: 9_000_006, displayName: "Límite Roblox" },
  demo_caido: { userId: 9_000_007, displayName: "Roblox Caído" },
};

const mockState = globalThis as unknown as { __dsMockPasses?: MockPass[] };
function mockPasses(): MockPass[] {
  mockState.__dsMockPasses ??= [
    { universeId: 7_000_001, passId: 5_000_001, name: "Robux Dussets", isForSale: true, priceInRobux: 9, creatorType: "User", creatorId: 9_000_001 },
    { universeId: 7_000_002, passId: 5_000_002, name: "Pase listo", isForSale: true, priceInRobux: 1_429, creatorType: "User", creatorId: 9_000_002 },
    { universeId: 7_000_008, passId: 5_000_008, name: "Pase privado", isForSale: true, priceInRobux: 1_429, creatorType: "User", creatorId: 9_000_002, privateGame: true },
    { universeId: 7_000_009, passId: 5_000_009, name: "Pase sin cuestionario", isForSale: true, priceInRobux: 1_429, creatorType: "User", creatorId: 9_000_005 },
    { universeId: 7_000_004, passId: 5_000_004, name: "Pase del grupo", isForSale: true, priceInRobux: 1_429, creatorType: "Group", creatorId: 77 },
    { universeId: 7_000_005, passId: 5_000_005, name: "Pase oculto", isForSale: false, priceInRobux: 1_429, creatorType: "User", creatorId: 9_000_005 },
  ];
  return mockState.__dsMockPasses;
}

/** Solo simulación: el "cliente" cambia el precio en Roblox; se refleja tras una lectura (propagación). */
export function mockSetPassPrice(passId: number, price: number): boolean {
  const p = mockPasses().find((x) => x.passId === passId);
  if (!p) return false;
  p.pendingPrice = { price, readsLeft: 1 };
  return true;
}

class MockGateway implements RobloxGateway {
  readonly mode = "mock" as const;
  private guard(userId: number) {
    if (userId === 9_000_006) throw new RobloxUnavailable("rate_limited", 30);
    if (userId === 9_000_007) throw new RobloxUnavailable("upstream");
  }
  private read(p: MockPass): MockPass {
    if (p.pendingPrice) {
      if (p.pendingPrice.readsLeft <= 0) {
        p.priceInRobux = p.pendingPrice.price;
        delete p.pendingPrice;
      } else p.pendingPrice.readsLeft -= 1;
    }
    return p;
  }
  async findUserByUsername(username: string) {
    const u = MOCK_USERS[username.toLowerCase()];
    return u ? { userId: u.userId, username: username.toLowerCase(), displayName: u.displayName, isBanned: false } : null;
  }
  async getUser(userId: number) {
    const e = Object.entries(MOCK_USERS).find(([, v]) => v.userId === userId);
    return e ? { userId, username: e[0], displayName: e[1].displayName, isBanned: false } : null;
  }
  async avatarUrl() {
    return null;
  }
  async listExperiences(userId: number) {
    this.guard(userId);
    const own = mockPasses().filter((p) => !p.privateGame && p.creatorId === userId || (p.creatorType === "Group" && userId === 9_000_004));
    return { items: [...new Set(own.map((p) => p.universeId))].map((u) => ({ universeId: u, name: `Experiencia de prueba ${u % 1000}` })), next: null };
  }
  async listPasses(universeId: number) {
    return { items: mockPasses().filter((p) => p.universeId === universeId).map((p) => ({ ...this.read(p) })), next: null };
  }
  async getPass(passId: number) {
    const p = mockPasses().find((x) => x.passId === passId);
    if (!p) return null;
    this.read(p);
    return {
      passId: p.passId,
      name: p.name,
      productType: "Game Pass",
      isForSale: p.isForSale,
      priceInRobux: p.priceInRobux,
      creatorType: p.creatorType,
      creatorTargetId: p.creatorId,
      creatorName: p.creatorType === "Group" ? "Grupo de prueba" : (Object.entries(MOCK_USERS).find(([, v]) => v.userId === p.creatorId)?.[0] ?? ""),
    };
  }
  async passIconUrl() {
    return null;
  }
  async gameAge(universeId: number) {
    return universeId === 7_000_009 ? { rated: false, minimumAge: 13 } : { rated: true, minimumAge: 16 };
  }
  // demo_cliente entró hace 3 días, demo_sinpase no está en el grupo y los demás llevan 30 días.
  async groupMembership(_groupId: number, userId: number) {
    this.guard(userId);
    if (userId === 9_000_003) return { member: false, joinedAt: null };
    return { member: true, joinedAt: new Date(Date.now() - (userId === 9_000_001 ? 3 : 30) * 86_400_000).toISOString() };
  }
  async listGroupMembers() {
    return Object.values(MOCK_USERS).map((u) => u.userId).filter((id) => id !== 9_000_003);
  }
}

const g = globalThis as unknown as { __dsRoblox?: RobloxGateway };
export function roblox(): RobloxGateway {
  g.__dsRoblox ??= process.env.ROBLOX_GATEWAY === "mock" ? new MockGateway() : new LiveGateway();
  return g.__dsRoblox;
}
