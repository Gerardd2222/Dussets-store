// Compra de Robux por Grupo: Roblox solo deja pagar desde un grupo a quien lleva un tiempo dentro.
// Módulo puro (sin "server-only"): lo usan el servidor, la página y las pruebas.

/** Días completos dentro del grupo antes de poder comprar por Grupo. */
export const GROUP_WAIT_DAYS = 14;

export interface RobloxGroup {
  id: number;
  name: string;
  url: string;
  image: string;
}

/** Grupos desde los que Dussets entrega. Para abrir otro, se agrega aquí: basta con cumplir en uno de ellos. */
export const ROBLOX_GROUPS: readonly RobloxGroup[] = [
  { id: 35979271, name: "Dussets Entertaiment", url: "https://www.roblox.com/es/communities/35979271/Dussets-Entertaiment#!/about", image: "/img/grupo-dussets.webp" },
];

export interface GroupMembership {
  groupId: number;
  member: boolean;
  /** Desde cuándo está (ISO). null = es miembro, pero no se sabe desde cuándo. */
  since: string | null;
  /** true: fecha de ingreso que da Roblox. false: primera vez que la tienda lo vio en el grupo. */
  exact: boolean;
}

export interface GroupEligibility {
  status: "ready" | "waiting" | "not_member";
  groupId: number | null;
  since: string | null;
  exact: boolean;
  /** Cuándo podrá comprar (solo en "waiting"). */
  readyAt: string | null;
  daysLeft: number;
}

const DAY = 86_400_000;

/** Se queda con el grupo que antes cumple el plazo. Sin fecha conocida cuenta desde ahora (nunca se da por cumplido). */
export function groupEligibility(memberships: readonly GroupMembership[], now = Date.now()): GroupEligibility {
  const best = memberships
    .filter((m) => m.member)
    .map((m) => ({ ...m, at: m.since ? Date.parse(m.since) : now }))
    .sort((a, b) => a.at - b.at)[0];
  if (!best) return { status: "not_member", groupId: null, since: null, exact: false, readyAt: null, daysLeft: GROUP_WAIT_DAYS };
  const readyAt = best.at + GROUP_WAIT_DAYS * DAY;
  const base = { groupId: best.groupId, since: new Date(best.at).toISOString(), exact: best.exact };
  if (readyAt <= now) return { status: "ready", ...base, readyAt: null, daysLeft: 0 };
  return { status: "waiting", ...base, readyAt: new Date(readyAt).toISOString(), daysLeft: Math.ceil((readyAt - now) / DAY) };
}
