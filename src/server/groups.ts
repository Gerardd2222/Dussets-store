import "server-only";
import { mutateDb, readDb } from "./store.ts";
import { DomainError } from "./errors.ts";
import { roblox, RobloxUnavailable } from "./roblox/gateway.ts";
import { GROUP_WAIT_DAYS, groupEligibility, ROBLOX_GROUPS, type GroupEligibility, type GroupMembership } from "./domain/groups.ts";

// ¿Puede esta cuenta de Roblox recibir Robux por Grupo?
// Con ROBLOX_OPEN_CLOUD_KEY, Roblox da la fecha exacta de ingreso. Sin ella solo dice si es miembro: la tienda anota
// la primera vez que vio a cada miembro y cuenta desde ahí (nunca de menos, a veces de más).

const SYNC_EVERY = 6 * 3_600_000;

/** Fecha en que la tienda vio por primera vez a la persona en el grupo; de paso anota a los demás miembros. */
async function firstSeen(groupId: number, userId: number): Promise<string> {
  const seen = (await readDb()).groupSeen?.[groupId];
  const known = seen?.members[userId];
  const fresh = !!seen && Date.now() - Date.parse(seen.syncedAt) < SYNC_EVERY;
  if (known && fresh) return known;
  const ids = fresh ? null : await roblox().listGroupMembers(groupId).catch(() => null);
  return mutateDb((db) => {
    const now = new Date().toISOString();
    const old = db.groupSeen?.[groupId]?.members ?? {};
    // Con la lista completa, quien salió del grupo se borra: si vuelve, empieza a contar otra vez.
    const members = ids ? Object.fromEntries(ids.map((id) => [id, old[id] ?? now])) : { ...old };
    members[userId] ??= old[userId] ?? now;
    db.groupSeen = { ...db.groupSeen, [groupId]: { syncedAt: ids ? now : (db.groupSeen?.[groupId]?.syncedAt ?? new Date(0).toISOString()), members } };
    return members[userId]!;
  });
}

export async function checkGroups(userId: number): Promise<GroupEligibility> {
  try {
    const list: GroupMembership[] = [];
    for (const g of ROBLOX_GROUPS) {
      const m = await roblox().groupMembership(g.id, userId);
      if (!m.member) list.push({ groupId: g.id, member: false, since: null, exact: false });
      else if (m.joinedAt) list.push({ groupId: g.id, member: true, since: m.joinedAt, exact: true });
      else list.push({ groupId: g.id, member: true, since: await firstSeen(g.id, userId), exact: false });
    }
    return groupEligibility(list);
  } catch (e) {
    // Si no se puede comprobar, no se vende: es lo que evita cobrar un pedido que no se puede entregar.
    if (e instanceof RobloxUnavailable) throw new DomainError("roblox_unavailable", "Roblox no responde y no pudimos revisar el grupo. Intenta de nuevo en un momento.", 503);
    throw e;
  }
}

const day = (iso: string) => new Date(iso).toLocaleDateString("es-CO", { day: "numeric", month: "long", timeZone: "America/Bogota" });

/** Corta la compra por Grupo si la cuenta aún no cumple el plazo. */
export async function assertGroupReady(userId: number, username: string): Promise<void> {
  const e = await checkGroups(userId);
  if (e.status === "ready") return;
  if (e.status === "not_member") {
    throw new DomainError("group_join", `@${username} no está en el grupo de Dussets. Para comprar por Grupo hay que llevar ${GROUP_WAIT_DAYS} días dentro. Si los necesitas ya, elige Gamepass.`, 409);
  }
  throw new DomainError("group_wait", `@${username} podrá comprar por Grupo desde el ${day(e.readyAt!)}: Roblox pide ${GROUP_WAIT_DAYS} días en el grupo. Si los necesitas ya, elige Gamepass.`, 409, { readyAt: e.readyAt });
}
