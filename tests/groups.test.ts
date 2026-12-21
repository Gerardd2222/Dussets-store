import { test } from "node:test";
import assert from "node:assert/strict";
import { GROUP_WAIT_DAYS, groupEligibility, ROBLOX_GROUPS } from "../src/server/domain/groups.ts";

const NOW = Date.parse("2026-12-21T18:00:00Z");
const ago = (days: number) => new Date(NOW - days * 86_400_000).toISOString();
const m = (groupId: number, since: string | null, exact = true) => ({ groupId, member: true, since, exact });

test("grupo: 14 días completos; ni uno menos", () => {
  assert.equal(GROUP_WAIT_DAYS, 14);
  assert.equal(groupEligibility([m(1, ago(14))], NOW).status, "ready");
  const casi = groupEligibility([m(1, new Date(NOW - 14 * 86_400_000 + 60_000).toISOString())], NOW);
  assert.equal(casi.status, "waiting", "falta un minuto: todavía no");
  assert.equal(casi.daysLeft, 1);
  const nuevo = groupEligibility([m(1, ago(3))], NOW);
  assert.equal(nuevo.daysLeft, 11);
  assert.equal(nuevo.readyAt, "2027-01-01T18:00:00.000Z");
});

test("grupo: quien no está dentro no puede comprar; sin fecha conocida cuenta desde hoy", () => {
  assert.equal(groupEligibility([{ groupId: 1, member: false, since: null, exact: false }], NOW).status, "not_member");
  const sinFecha = groupEligibility([m(1, null, false)], NOW);
  assert.equal(sinFecha.status, "waiting");
  assert.equal(sinFecha.daysLeft, 14);
});

test("grupo: con varios grupos basta cumplir en uno", () => {
  const e = groupEligibility([m(1, ago(2)), m(2, ago(20)), { groupId: 3, member: false, since: null, exact: false }], NOW);
  assert.equal(e.status, "ready");
  assert.equal(e.groupId, 2);
  assert.ok(ROBLOX_GROUPS.some((g) => g.id === 35979271 && g.url.includes("35979271")));
});
