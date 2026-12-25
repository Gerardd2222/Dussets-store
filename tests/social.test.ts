import { test } from "node:test";
import assert from "node:assert/strict";
import { discordIdentity, googleIdentity, isInAppBrowser } from "../src/server/domain/social.ts";

const o = { clientId: "cliente", nonce: "n1" };
const token = (c: object) => `x.${Buffer.from(JSON.stringify({ iss: "https://accounts.google.com", aud: "cliente", nonce: "n1", sub: "123", email: "Ana@Test.dev", email_verified: true, exp: Date.now() / 1000 + 600, ...c })).toString("base64url")}.y`;

test("Google: acepta lo correcto y rechaza otro emisor, otra app, otro intento, vencido o correo sin verificar", () => {
  assert.deepEqual(googleIdentity(token({}), o), { provider: "google", sub: "123", email: "ana@test.dev" });
  for (const bad of [{ iss: "https://evil.example" }, { aud: "otra" }, { nonce: "n2" }, { exp: 1 }, { exp: undefined }, { email_verified: false }, { email_verified: "true" }, { email: undefined }, { sub: "" }]) assert.throws(() => googleIdentity(token(bad), o), JSON.stringify(bad));
  assert.throws(() => googleIdentity("", o));
});

test("Discord: exige correo verificado", () => {
  assert.equal(discordIdentity({ id: "9", email: "a@b.co", verified: true }).email, "a@b.co");
  assert.throws(() => discordIdentity({ id: "9", email: "a@b.co", verified: false }));
  assert.throws(() => discordIdentity({ id: "9", email: null, verified: true }));
});

test("navegadores de Instagram y TikTok", () => {
  assert.ok(isInAppBrowser("Mozilla/5.0 (iPhone) AppleWebKit Mobile Instagram 300.0"));
  assert.ok(isInAppBrowser("Mozilla/5.0 (Linux; Android 14; Pixel; wv) musical_ly_2023"));
  assert.ok(!isInAppBrowser("Mozilla/5.0 (Linux; Android 14) Chrome/140 Mobile Safari/537.36"));
});
