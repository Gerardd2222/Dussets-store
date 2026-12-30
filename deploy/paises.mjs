// Resumen de visitas por país a partir del registro de Caddy. Lo llama paises.sh. No imprime ninguna IP.
import { createReadStream, readdirSync, readFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { createGunzip } from "node:zlib";
import path from "node:path";

const [dbDir, logDir] = process.argv.slice(2);

const v4 = (ip) => ip.split(".").reduce((n, x) => n * 256 + Number(x), 0);
const v6 = (ip) => {
  const [a, b] = ip.split("%")[0].split("::");
  const h = a ? a.split(":") : [], t = b ? b.split(":") : [];
  const all = b === undefined ? h : [...h, ...Array(8 - h.length - t.length).fill("0"), ...t];
  return all.reduce((n, x) => (n << 16n) | BigInt(parseInt(x || "0", 16)), 0n);
};
function table(name, parse) {
  const from = [], to = [], cc = [];
  for (const line of readFileSync(path.join(dbDir, name), "utf8").split("\n")) {
    const [a, b, c] = line.trim().replaceAll('"', "").split(",");
    if (c) { from.push(parse(a)); to.push(parse(b)); cc.push(c); }
  }
  return (ip) => {
    let lo = 0, hi = from.length - 1;
    while (lo <= hi) {
      const m = (lo + hi) >> 1;
      if (ip < from[m]) hi = m - 1; else if (ip > to[m]) lo = m + 1; else return cc[m];
    }
    return "ZZ";
  };
}
const find4 = table("geo-whois-asn-country-ipv4.csv", v4);
const find6 = table("geo-whois-asn-country-ipv6.csv", v6);
const LOCAL = /^(10\.|127\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|::1$|f[cd])/i;
const countryOf = (raw) => {
  const ip = raw.replace(/^::ffff:(?=\d+\.)/i, "");
  return ip.includes(":") ? find6(v6(ip)) : find4(v4(ip));
};

const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|telegram|curl|wget|python|node|axios|go-http|headless|lighthouse|monitor|scan|^$/i;
const people = new Map(); // IP → { js, page, pay, order }
let first = Infinity, last = 0;

const files = readdirSync(logDir).filter((f) => /^dussets.*\.log(\.gz)?$/.test(f));
for (const f of files) {
  const src = createReadStream(path.join(logDir, f));
  for await (const line of createInterface({ input: f.endsWith(".gz") ? src.pipe(createGunzip()) : src })) {
    let e;
    try { e = JSON.parse(line); } catch { continue; }
    const r = e.request;
    const ip = r?.client_ip ?? r?.remote_ip;
    if (!ip || LOCAL.test(ip) || e.status >= 400 || BOT.test(r.headers?.["User-Agent"]?.[0] ?? "")) continue;
    const p = people.get(ip) ?? {};
    const uri = r.uri ?? "";
    // La tienda pide /api/me desde el navegador: quien lo hizo cargó la página de verdad (los robots casi nunca).
    if (uri.startsWith("/api/me")) p.js = true;
    if (/^\/checkout(\?|$)/.test(uri) || uri.startsWith("/api/checkout/quote")) p.pay = true;
    if (r.method === "POST" && uri.startsWith("/api/checkout/order")) p.order = true;
    people.set(ip, p);
    first = Math.min(first, e.ts); last = Math.max(last, e.ts);
  }
}
const rows = new Map();
for (const [ip, p] of people) {
  if (!p.js) continue;
  const cc = countryOf(ip);
  const r = rows.get(cc) ?? { n: 0, pay: 0, order: 0 };
  r.n++; if (p.pay) r.pay++; if (p.order) r.order++;
  rows.set(cc, r);
}
if (!rows.size) { console.log("No encontré visitas de personas en el registro."); process.exit(0); }
const names = new Intl.DisplayNames("es", { type: "region" });
const day = (t) => new Date(t * 1000).toLocaleDateString("es-CO", { timeZone: "America/Bogota", day: "numeric", month: "short", year: "numeric" });
const line = (a, b, c, d) => console.log(a.padEnd(26) + String(b).padStart(10) + String(c).padStart(18) + String(d).padStart(17));
console.log(`\nVisitas del ${day(first)} al ${day(last)}\n`);
line("País", "Entraron", "Llegaron al pago", "Hicieron pedido");
const total = { n: 0, pay: 0, order: 0 };
for (const [cc, r] of [...rows].sort((a, b) => b[1].n - a[1].n)) {
  line(cc === "ZZ" ? "Sin identificar" : (names.of(cc) ?? cc), r.n, r.pay, r.order);
  for (const k in total) total[k] += r[k];
}
line("Total", total.n, total.pay, total.order);
console.log("\nSe cuentan conexiones distintas, no personas exactas: el celular cambia de IP y tus propias visitas también entran.");
console.log("Estados Unidos, Irlanda, Países Bajos y similares suelen ser robots o VPN.");
