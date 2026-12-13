"use client";

import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Copy, Gift, Link2, Send, Share2, Trophy, Users, Wallet, Percent, ChevronDown } from "lucide-react";
import { apiFetch } from "@/features/store/StoreProvider";
import { Dialog } from "@/components/ui/Dialog";
import { Money } from "@/components/ui/Money";
import { relativeTime } from "@/features/activity/useActivity";

interface Panel {
  rules: { enabled: boolean; commissionBps: number; friendDiscountBps: number };
  code: string | null;
  link: string | null;
  referredBy: { name: string } | null;
  canApplyCode: boolean;
  stats: { invited: number; buyers: number; pendingMinor: number; availableMinor: number; position: number | null };
  invited: Array<{ name: string; joinedAt: string; purchases: number; earnedMinor: number }>;
  commissions: Array<{ id: string; amountMinor: number; status: "pending" | "available" | "void"; at: string; order: string | null }>;
  ranking: Array<{ position: number; name: string; buyers: number; you: boolean }>;
}

const TUTORIAL_KEY = "ds_ref_tutorial_v1";
const pct = (bps: number) => `${(bps / 100).toLocaleString("es-CO")} %`;

function Tutorial({ open, onClose, rules }: { open: boolean; onClose: () => void; rules: Panel["rules"] }) {
  const [i, setI] = useState(0);
  const slides = [
    { art: <div className="tut__art tut__art--hub"><span><Share2 size={16} /> Compartir</span><span><Wallet size={16} /> Comisiones</span><span className="tut__me"><Users size={30} /></span><span><Trophy size={16} /> Ranking</span><span><Users size={16} /> Invitados</span></div>, title: "Así funciona tu panel", text: "Aquí compartes tu código, ves lo que ganas y sigues a tus amigos. Te lo mostramos en tres pasos cortos." },
    { art: <div className="tut__art"><div className="tut__code"><Link2 size={18} /> Tu código</div><div className="tut__nets"><span>WhatsApp</span><span>Telegram</span><span>Discord</span><span>TikTok</span><span>X</span></div></div>, title: "Tu código, listo para compartir", text: `Tienes tu enlace y un mensaje listo para WhatsApp, Discord, TikTok y más. Tus amigos entran con ${pct(rules.friendDiscountBps)} de descuento en su primera compra.` },
    { art: <div className="tut__art"><div className="tut__calc"><div><span>Si un amigo compra</span><strong>40.000 COP</strong></div><div><span>Tú ganas <em>{pct(rules.commissionBps)}</em></span><strong className="is-ok">{(40_000 * rules.commissionBps / 10_000).toLocaleString("es-CO")} COP</strong></div></div></div>, title: "Cuando tu amigo compra, una parte es tuya", text: "Tu parte es un porcentaje de lo que pagan en Dussets. Se suma a tu saldo cuando su pedido se entrega por completo." },
    { art: <div className="tut__art tut__art--podium"><span className="p2">2</span><span className="p1">1</span><span className="p3">3</span></div>, title: "Sigue a tus amigos y sube en el ranking", text: "En Invitados ves quién entró con tu código y quién ya compró. En Ranking, quién trajo más amigos que compran." },
  ];
  const s = slides[i]!;
  return (
    <Dialog open={open} onClose={onClose} label="Cómo funciona el programa de referidos" className="tut">
      {s.art}
      <div className="tut__dots" aria-hidden="true">{slides.map((_, n) => <span key={n} className={n <= i ? "is-on" : ""} />)}</div>
      <div className="tut__body">
        <h2>{s.title}</h2>
        <p className="muted">{s.text}</p>
      </div>
      <div className="tut__foot">
        {i < slides.length - 1 ? <button type="button" className="link-btn" onClick={onClose}>Saltar</button> : <span />}
        <div className="btn-row">
          {i > 0 && <button type="button" className="icon-btn" aria-label="Anterior" onClick={() => setI(i - 1)}><ArrowLeft size={16} /></button>}
          {i < slides.length - 1 ? (
            <button type="button" className="btn btn--primary" onClick={() => setI(i + 1)}>Siguiente <ArrowRight size={16} aria-hidden="true" /></button>
          ) : (
            <button type="button" className="btn btn--primary" onClick={onClose}>Empezar</button>
          )}
        </div>
      </div>
    </Dialog>
  );
}

function ShareButtons({ link, code, discount }: { link: string; code: string; discount: string }) {
  const [copied, setCopied] = useState<string | null>(null);
  const msg = `Compra Robux e ítems de Roblox en Dussets Store con mi código ${code} y te llevas ${discount} de descuento en tu primera compra: ${link}`;
  const copy = (what: string, text: string) => navigator.clipboard?.writeText(text).then(() => { setCopied(what); setTimeout(() => setCopied(null), 1500); }).catch(() => {});
  const nets = [
    { id: "whatsapp", label: "WhatsApp", href: `https://wa.me/?text=${encodeURIComponent(msg)}` },
    { id: "telegram", label: "Telegram", href: `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(msg)}` },
    { id: "x", label: "X", href: `https://twitter.com/intent/tweet?text=${encodeURIComponent(msg)}` },
  ];
  return (
    <div className="share">
      {nets.map((n) => <a key={n.id} className={`share__btn share__btn--${n.id}`} href={n.href} target="_blank" rel="noopener noreferrer"><Send size={15} aria-hidden="true" /> {n.label}</a>)}
      <button type="button" className="share__btn" onClick={() => copy("discord", msg)}>{copied === "discord" ? <Check size={15} /> : <Copy size={15} />} Discord</button>
      <button type="button" className="share__btn" onClick={() => copy("tiktok", msg)}>{copied === "tiktok" ? <Check size={15} /> : <Copy size={15} />} TikTok</button>
      <button type="button" className="share__btn" onClick={() => copy("msg", msg)}>{copied === "msg" ? <Check size={15} /> : <Copy size={15} />} Copiar mensaje</button>
    </div>
  );
}

const FAQ = (r: Panel["rules"]) => [
  { q: "¿Cuánto gano exactamente?", a: `El ${pct(r.commissionBps)} de lo que paga cada amigo que entró con tu código, en cada compra de productos (la membresía no cuenta).` },
  { q: "¿Cuándo llega lo que gano?", a: "Aparece como pendiente cuando tu amigo paga y pasa a disponible cuando su pedido se entrega por completo. Si el pedido se reembolsa, la comisión se anula." },
  { q: "¿Qué puedo hacer con el saldo?", a: "Usarlo al pagar cualquier compra en Dussets. Lo ves en Billetera y en Transacciones." },
  { q: "¿Qué gana mi amigo?", a: `${pct(r.friendDiscountBps)} de descuento en su primera compra, aplicado automáticamente al pagar.` },
  { q: "¿Puedo usar mi propio código?", a: "No. Un código solo vale para cuentas nuevas de otras personas, antes de su primera compra." },
];

export function ReferralPanel() {
  const [p, setP] = useState<Panel | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tut, setTut] = useState(false);
  const [desired, setDesired] = useState("");
  const [friendCode, setFriendCode] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [sale, setSale] = useState(40_000);
  const [copied, setCopied] = useState(false);
  const [tab, setTab] = useState<"invitados" | "comisiones" | "ranking">("invitados");

  const load = () => apiFetch<Panel>("/api/referrals/panel").then(setP).catch((e) => setErr((e as Error).message));
  useEffect(() => {
    void load();
    try {
      if (!localStorage.getItem(TUTORIAL_KEY)) setTut(true);
    } catch {}
  }, []);
  const closeTut = () => {
    setTut(false);
    try { localStorage.setItem(TUTORIAL_KEY, "1"); } catch {}
  };

  if (err) return <p className="field__error">{err}</p>;
  if (!p) return <p className="muted">Cargando…</p>;
  const r = p.rules;
  const steps = [
    { done: !!p.code, title: "Crea tu código y compártelo", text: `Tu amigo entra con ${pct(r.friendDiscountBps)} de descuento en su primera compra.` },
    { done: p.stats.buyers > 0, title: "Tu amigo compra", text: `Te llevas el ${pct(r.commissionBps)} de lo que paga. Cada compra suma.` },
    { done: p.stats.availableMinor > 0, title: "Recibes tu saldo", text: "Llega a tu billetera cuando su pedido se entrega, y lo usas al pagar." },
  ];
  const doneCount = steps.filter((s) => s.done).length;

  return (
    <div className="ref">
      <Tutorial open={tut} onClose={closeTut} rules={r} />

      <section className="ref__hero card">
        <div>
          <p className="eyebrow">Programa de referidos</p>
          <h1>Tus amigos compran. <span className="ref__hl">Tú ganas el {pct(r.commissionBps)}.</span></h1>
          <p className="muted">Comparte tu código. Tu amigo ahorra un <strong>{pct(r.friendDiscountBps)} en su primera compra</strong> y tú recibes <strong>el {pct(r.commissionBps)} de todo lo que compre</strong> como saldo de Dussets.</p>
          {p.code && p.link ? (
            <div className="ref__link">
              <span className="ref__url"><Link2 size={16} aria-hidden="true" /> {p.link.replace(/^https?:\/\//, "")}</span>
              <button type="button" className="btn btn--primary" onClick={() => navigator.clipboard?.writeText(p.link!).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); })}>
                {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />} {copied ? "Copiado" : "Copiar enlace"}
              </button>
            </div>
          ) : (
            <form className="ref__create" onSubmit={async (e) => { e.preventDefault(); setMsg(null); try { await apiFetch("/api/referrals/code", { code: desired || undefined }); await load(); } catch (x) { setMsg((x as Error).message); } }}>
              <input value={desired} onChange={(e) => setDesired(e.target.value.toUpperCase())} placeholder="TUCODIGO (opcional)" maxLength={16} aria-label="Código deseado" />
              <button className="btn btn--primary"><Gift size={16} aria-hidden="true" /> Crear mi código</button>
            </form>
          )}
          {msg && <p className="field__error" role="alert">{msg}</p>}
          <button type="button" className="link-btn" onClick={() => setTut(true)}>Ver cómo funciona</button>
        </div>
        <div className="ref__net" aria-hidden="true">
          <div className="ref__balance"><small>Tu saldo por referidos</small><strong><Money minor={p.stats.availableMinor} currency="COP" /></strong><span>Pendiente: <Money minor={p.stats.pendingMinor} currency="COP" /></span></div>
          {["#f59e0b", "#06b6d4", "#8b5cf6", "#ec4899"].map((c, n) => <span key={n} className={`ref__dot ref__dot--${n}`} style={{ background: `radial-gradient(circle at 35% 30%, #fff8, ${c})` }} />)}
        </div>
      </section>

      {p.code && p.link && (
        <section className="card ref__sec">
          <h2><Share2 size={20} aria-hidden="true" /> Compartir</h2>
          <p className="muted">Tu código es <strong className="ref__code">{p.code}</strong>. Envíalo con un mensaje ya escrito:</p>
          <ShareButtons link={p.link} code={p.code} discount={pct(r.friendDiscountBps)} />
        </section>
      )}

      <div className="ref__grid">
        <section className="card ref__sec">
          <div className="ref__steps-head"><h2>Primeros pasos</h2><span className="muted">{doneCount} de 3</span></div>
          <div className="ref__progress">{steps.map((s, n) => <span key={n} className={s.done ? "is-on" : ""} />)}</div>
          <ol className="ref__steps">
            {steps.map((s, n) => (
              <li key={n} className={s.done ? "is-done" : n === doneCount ? "is-now" : ""}>
                <span className="ref__num">{s.done ? <Check size={14} /> : n + 1}</span>
                <div>{n === doneCount && !s.done && <span className="tag">Ahora</span>}<strong>{s.title}</strong><small className="muted">{s.text}</small></div>
              </li>
            ))}
          </ol>
        </section>

        <section className="card ref__sec">
          <h2><Percent size={20} aria-hidden="true" /> ¿Cuánto puedes ganar?</h2>
          <p className="muted">Tú ganas</p>
          <strong className="ref__earn"><Money minor={Math.floor((sale * r.commissionBps) / 10_000)} currency="COP" /></strong>
          <label className="field">
            <span>si un amigo compra <strong><Money minor={sale} currency="COP" /></strong></span>
            <input type="range" min={3_000} max={400_000} step={1_000} value={sale} onChange={(e) => setSale(Number(e.target.value))} />
          </label>
          <p className="muted ref__fine">Tu comisión es del {pct(r.commissionBps)} de lo que tus amigos pagan en productos, sin contar su cashback.</p>
        </section>
      </div>

      <div className="kpis kpis--4">
        <div className="kpi"><small>Invitados</small><strong>{p.stats.invited}</strong><small className="muted">Entraron con tu código</small></div>
        <div className="kpi"><small>Ya compraron</small><strong>{p.stats.buyers}</strong><small className="muted">Amigos con al menos una compra</small></div>
        <div className="kpi kpi--accent"><small>Ganado disponible</small><strong><Money minor={p.stats.availableMinor} currency="COP" /></strong><small className="muted">Pendiente: <Money minor={p.stats.pendingMinor} currency="COP" /></small></div>
        <div className="kpi"><small>Tu puesto</small><strong>{p.stats.position ? `#${p.stats.position}` : "—"}</strong><small className="muted">En el ranking</small></div>
      </div>

      <section className="card ref__sec">
        <div className="chips" role="tablist">
          {(["invitados", "comisiones", "ranking"] as const).map((t) => <button key={t} type="button" role="tab" aria-selected={tab === t} className={`chip ${tab === t ? "is-on" : ""}`} onClick={() => setTab(t)}>{t === "invitados" ? "Invitados" : t === "comisiones" ? "Comisiones" : "Ranking"}</button>)}
        </div>
        {tab === "invitados" && (p.invited.length ? (
          <ul className="ref__list">{p.invited.map((u, n) => <li key={n}><span className="rvc__av">{u.name.slice(0, 2).toUpperCase()}</span><span><strong>{u.name}</strong><small className="muted">Se unió {relativeTime(u.joinedAt)} · {u.purchases} {u.purchases === 1 ? "compra" : "compras"}</small></span><strong className="is-ok">+<Money minor={u.earnedMinor} currency="COP" /></strong></li>)}</ul>
        ) : <div className="ref__empty"><strong>Aún no tienes invitados</strong><p className="muted">Comparte tu enlace. Cuando alguien se una con tu código, aparece aquí con lo que ganas.</p></div>)}
        {tab === "comisiones" && (p.commissions.length ? (
          <ul className="ref__list">{p.commissions.map((c) => <li key={c.id}><span className="rvc__av"><Wallet size={16} /></span><span><strong>Comisión {c.order ? `· ${c.order}` : ""}</strong><small className="muted">{relativeTime(c.at)} · {c.status === "pending" ? "pendiente hasta la entrega" : c.status === "available" ? "disponible en tu saldo" : "anulada por reembolso"}</small></span><strong className={c.status === "void" ? "muted" : "is-ok"}>+<Money minor={c.amountMinor} currency="COP" /></strong></li>)}</ul>
        ) : <div className="ref__empty"><strong>Sin comisiones todavía</strong><p className="muted">Cuando un amigo pague, verás aquí cada compra y cuánto te toca.</p></div>)}
        {tab === "ranking" && (p.ranking.length ? (
          <ol className="ref__list ref__rank">{p.ranking.map((x) => <li key={x.position} className={x.you ? "is-you" : ""}><span className={`ref__medal m${x.position}`}>{x.position}</span><span><strong>{x.name}{x.you ? " (tú)" : ""}</strong><small className="muted">{x.buyers} {x.buyers === 1 ? "amigo que compró" : "amigos que compraron"}</small></span><Trophy size={16} aria-hidden="true" /></li>)}</ol>
        ) : <div className="ref__empty"><strong>El ranking empieza con la primera compra</strong><p className="muted">Gana un puesto por cada amigo que compre con tu código.</p></div>)}
      </section>

      {p.canApplyCode && (
        <section className="card ref__sec">
          <h2>¿Te invitó un amigo?</h2>
          <p className="muted">Escribe su código antes de tu primera compra y te llevas {pct(r.friendDiscountBps)} de descuento.</p>
          <form className="ref__create" onSubmit={async (e) => { e.preventDefault(); setMsg(null); try { await apiFetch("/api/referrals/apply", { code: friendCode }); setFriendCode(""); await load(); } catch (x) { setMsg((x as Error).message); } }}>
            <input value={friendCode} onChange={(e) => setFriendCode(e.target.value.toUpperCase())} placeholder="CÓDIGO" maxLength={16} aria-label="Código de tu amigo" required />
            <button className="btn btn--secondary">Aplicar código</button>
          </form>
        </section>
      )}
      {p.referredBy && <p className="muted">Te invitó {p.referredBy.name}. Tu primera compra lleva {pct(r.friendDiscountBps)} de descuento.</p>}

      <section className="card ref__sec">
        <h2>Preguntas frecuentes</h2>
        <div className="ref__faq">
          {FAQ(r).map((f) => <details key={f.q}><summary>{f.q} <ChevronDown size={16} aria-hidden="true" /></summary><p className="muted">{f.a}</p></details>)}
        </div>
      </section>
    </div>
  );
}
