"use client";

import { useEffect, useState } from "react";
import { Check, ChevronDown, Copy, Gift, Link2, Minus, Plus, Send, Trophy, Users, Wallet, X } from "lucide-react";
import { apiFetch } from "@/features/store/StoreProvider";
import { Money } from "@/components/ui/Money";
import { relativeTime } from "@/features/activity/useActivity";

interface Panel {
  rules: { enabled: boolean; commissionBps: number; friendDiscountBps: number; friendBoostUntil?: string | null };
  code: string | null;
  link: string | null;
  referredBy: { name: string } | null;
  canApplyCode: boolean;
  stats: { invited: number; buyers: number; pendingMinor: number; availableMinor: number; position: number | null };
  invited: Array<{ name: string; joinedAt: string; purchases: number; earnedMinor: number }>;
  commissions: Array<{ id: string; amountMinor: number; status: "pending" | "available" | "void"; at: string; order: string | null }>;
  ranking: Array<{ position: number; name: string; buyers: number; you: boolean }>;
}

const GUIDE_KEY = "ds_ref_guide_hidden";
const pct = (bps: number) => `${(bps / 100).toLocaleString("es-CO")} %`;

function Stepper({ value, onChange, min, max, step, label, format }: { value: number; onChange: (n: number) => void; min: number; max: number; step: number; label: string; format: (n: number) => React.ReactNode }) {
  return (
    <div className="rstep">
      <span className="rstep__label">{label}</span>
      <div className="rstep__ctl">
        <button type="button" aria-label={`Menos: ${label}`} onClick={() => onChange(Math.max(min, value - step))} disabled={value <= min}><Minus size={16} /></button>
        <strong>{format(value)}</strong>
        <button type="button" aria-label={`Más: ${label}`} onClick={() => onChange(Math.min(max, value + step))} disabled={value >= max}><Plus size={16} /></button>
      </div>
    </div>
  );
}

function Share({ link, code, discount }: { link: string; code: string; discount: string }) {
  const [copied, setCopied] = useState<string | null>(null);
  const msg = `Te paso mi código de Dussets Store: ${code}. Con él tienes ${discount} de descuento en tu primera compra de Robux o ítems. ${link}`;
  const copy = (what: string, text: string) => navigator.clipboard?.writeText(text).then(() => { setCopied(what); setTimeout(() => setCopied(null), 1500); }).catch(() => {});
  return (
    <div className="rshare">
      <a href={`https://wa.me/?text=${encodeURIComponent(msg)}`} target="_blank" rel="noopener noreferrer"><Send size={14} aria-hidden="true" /> WhatsApp</a>
      <a href={`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(msg)}`} target="_blank" rel="noopener noreferrer"><Send size={14} aria-hidden="true" /> Telegram</a>
      <a href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(msg)}`} target="_blank" rel="noopener noreferrer"><Send size={14} aria-hidden="true" /> X</a>
      <button type="button" onClick={() => copy("msg", msg)}>{copied === "msg" ? <Check size={14} /> : <Copy size={14} />} Mensaje para Discord o TikTok</button>
    </div>
  );
}

export function ReferralPanel() {
  const [p, setP] = useState<Panel | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [guide, setGuide] = useState(true);
  const [desired, setDesired] = useState("");
  const [friendCode, setFriendCode] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [friends, setFriends] = useState(3);
  const [spend, setSpend] = useState(30_000);
  const [copied, setCopied] = useState(false);
  const [view, setView] = useState<"actividad" | "ranking">("actividad");

  const load = () => apiFetch<Panel>("/api/referrals/panel").then(setP).catch((e) => setErr((e as Error).message));
  useEffect(() => {
    void load();
    try {
      setGuide(!localStorage.getItem(GUIDE_KEY));
    } catch {}
  }, []);
  const hideGuide = () => {
    setGuide(false);
    try { localStorage.setItem(GUIDE_KEY, "1"); } catch {}
  };

  if (err) return <p className="field__error">{err}</p>;
  if (!p) return <p className="muted">Cargando…</p>;
  const r = p.rules;
  const steps = [
    { done: !!p.code, title: "Crea tu código", text: "Elige uno fácil de recordar o deja que lo creemos por ti." },
    { done: p.stats.invited > 0, title: "Compártelo", text: `Tu amigo entra con tu enlace y tiene ${pct(r.friendDiscountBps)} de descuento en su primera compra.` },
    { done: p.stats.availableMinor > 0, title: "Recibe saldo", text: `Te llevas el ${pct(r.commissionBps)} de lo que pague. Llega a tu saldo cuando su pedido se entrega.` },
  ];
  const monthly = Math.floor((friends * spend * r.commissionBps) / 10_000);
  const activity = [
    ...p.invited.map((u) => ({ at: u.joinedAt, icon: <Users size={15} />, title: `${u.name} se unió con tu código`, meta: `${u.purchases} ${u.purchases === 1 ? "compra" : "compras"}`, amount: u.earnedMinor, state: "" })),
    ...p.commissions.map((c) => ({ at: c.at, icon: <Wallet size={15} />, title: `Comisión${c.order ? ` · ${c.order}` : ""}`, meta: c.status === "pending" ? "Pendiente hasta la entrega" : c.status === "available" ? "En tu saldo" : "Anulada por reembolso", amount: c.amountMinor, state: c.status })),
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));

  return (
    <div className="refs">
      <header className="refs__head">
        <div>
          <p className="eyebrow">Programa de amigos</p>
          <h1>Invita a tus amigos. <span className="chrome-text">Gana saldo con cada compra suya.</span></h1>
          <p className="muted">Tu amigo paga {pct(r.friendDiscountBps)} menos en su primera compra y tú recibes el {pct(r.commissionBps)} de lo que compre, como saldo para tus próximos pedidos.</p>
          {r.friendBoostUntil && <p><strong>Promoción: {pct(r.friendDiscountBps)} para tu amigo hasta el {new Date(Date.parse(r.friendBoostUntil) - 1).toLocaleDateString("es-CO", { day: "numeric", month: "long", timeZone: "America/Bogota" })}.</strong></p>}
        </div>
        <div className="refcard-wrap">
          <div className="refcard" aria-label="Tu código de amigo">
            <span className="refcard__brand">DUSSETS · CÓDIGO DE AMIGO</span>
            <span className="refcard__chip" aria-hidden="true" />
            <strong className="refcard__code">{p.code ?? "• • • • • •"}</strong>
            <span className="refcard__foot"><span>{pct(r.friendDiscountBps)} para tu amigo</span><span>{pct(r.commissionBps)} para ti</span></span>
          </div>
          {p.code && p.link ? (
            <div className="refcard__actions">
              <span className="refcard__url"><Link2 size={14} aria-hidden="true" /> {p.link.replace(/^https?:\/\//, "")}</span>
              <button type="button" className="btn btn--primary btn--sm" onClick={() => navigator.clipboard?.writeText(p.link!).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); })}>
                {copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />} {copied ? "Copiado" : "Copiar enlace"}
              </button>
            </div>
          ) : (
            <form className="refcard__actions" onSubmit={async (e) => { e.preventDefault(); setMsg(null); try { await apiFetch("/api/referrals/code", { code: desired || undefined }); await load(); } catch (x) { setMsg((x as Error).message); } }}>
              <input value={desired} onChange={(e) => setDesired(e.target.value.toUpperCase())} placeholder="TU CÓDIGO (opcional)" maxLength={16} aria-label="Código deseado" />
              <button className="btn btn--primary btn--sm"><Gift size={15} aria-hidden="true" /> Crear mi código</button>
            </form>
          )}
          {msg && <p className="field__error" role="alert">{msg}</p>}
          {p.code && p.link && <Share link={p.link} code={p.code} discount={pct(r.friendDiscountBps)} />}
        </div>
      </header>

      {guide ? (
        <section className="guide">
          <div className="guide__head">
            <h2>Empieza aquí</h2>
            <button type="button" className="icon-btn icon-btn--sm" aria-label="Ocultar guía" onClick={hideGuide}><X size={15} /></button>
          </div>
          <ol className="guide__steps">
            {steps.map((s, n) => (
              <li key={s.title} className={s.done ? "is-done" : ""}>
                <span className="guide__n">{s.done ? <Check size={14} /> : n + 1}</span>
                <strong>{s.title}</strong>
                <small className="muted">{s.text}</small>
              </li>
            ))}
          </ol>
        </section>
      ) : (
        <button type="button" className="link-btn refs__guide-link" onClick={() => setGuide(true)}>Ver cómo funciona</button>
      )}

      <div className="refs__stats">
        <div><small>Amigos invitados</small><strong>{p.stats.invited}</strong></div>
        <div><small>Ya compraron</small><strong>{p.stats.buyers}</strong></div>
        <div><small>En tu saldo</small><strong><Money minor={p.stats.availableMinor} currency="COP" /></strong></div>
        <div><small>Por llegar</small><strong><Money minor={p.stats.pendingMinor} currency="COP" /></strong></div>
      </div>

      <div className="refs__grid">
        <section className="card refs__calc">
          <h2>¿Cuánto ganarías al mes?</h2>
          <Stepper label="Amigos que compran" value={friends} onChange={setFriends} min={1} max={50} step={1} format={(n) => n} />
          <Stepper label="Lo que gasta cada uno al mes" value={spend} onChange={setSpend} min={5_000} max={500_000} step={5_000} format={(n) => <Money minor={n} currency="COP" />} />
          <div className="refs__result">
            <span className="muted">Recibirías cada mes</span>
            <strong><Money minor={monthly} currency="COP" /></strong>
            <small className="muted">Al año: <Money minor={monthly * 12} currency="COP" /> en saldo para tus Robux.</small>
          </div>
        </section>

        <section className="card refs__act">
          <div className="seg refs__seg" role="tablist">
            <button type="button" role="tab" aria-selected={view === "actividad"} className={view === "actividad" ? "is-on" : ""} onClick={() => setView("actividad")}>Actividad</button>
            <button type="button" role="tab" aria-selected={view === "ranking"} className={view === "ranking" ? "is-on" : ""} onClick={() => setView("ranking")}>Ranking</button>
          </div>
          {view === "actividad" ? (
            activity.length ? (
              <ul className="refs__feed">
                {activity.map((a, i) => (
                  <li key={i} className={a.state === "void" ? "is-void" : ""}>
                    <span className="refs__ico" aria-hidden="true">{a.icon}</span>
                    <span><strong>{a.title}</strong><small className="muted">{relativeTime(a.at)} · {a.meta}</small></span>
                    {a.amount > 0 && <span className="refs__amt">+<Money minor={a.amount} currency="COP" /></span>}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted refs__empty">Cuando alguien use tu código o compre, lo verás aquí.</p>
            )
          ) : p.ranking.length ? (
            <ol className="refs__rank">
              {p.ranking.map((x) => (
                <li key={x.position} className={x.you ? "is-you" : ""}>
                  <span className="refs__pos">{x.position}</span>
                  <strong>{x.name}{x.you ? " · tú" : ""}</strong>
                  <span className="muted">{x.buyers} {x.buyers === 1 ? "amigo" : "amigos"}</span>
                  {x.position <= 3 && <Trophy size={15} aria-hidden="true" />}
                </li>
              ))}
            </ol>
          ) : (
            <p className="muted refs__empty">El ranking cuenta amigos que ya compraron. Sé el primero.</p>
          )}
        </section>
      </div>

      {p.canApplyCode && (
        <section className="card refs__apply">
          <div>
            <h2>¿Un amigo te pasó su código?</h2>
            <p className="muted">Escríbelo antes de tu primera compra y pagas {pct(r.friendDiscountBps)} menos.</p>
          </div>
          <form onSubmit={async (e) => { e.preventDefault(); setMsg(null); try { await apiFetch("/api/referrals/apply", { code: friendCode }); setFriendCode(""); await load(); } catch (x) { setMsg((x as Error).message); } }}>
            <input value={friendCode} onChange={(e) => setFriendCode(e.target.value.toUpperCase())} placeholder="CÓDIGO" maxLength={16} aria-label="Código de tu amigo" required />
            <button className="btn btn--secondary btn--sm">Aplicar</button>
          </form>
        </section>
      )}
      {p.referredBy && <p className="muted">Te invitó {p.referredBy.name}: tu primera compra lleva {pct(r.friendDiscountBps)} de descuento.</p>}

      <section className="refs__rules">
        <h2>Reglas claras</h2>
        {[
          ["¿Sobre qué gano?", `Sobre lo que tu amigo paga en Robux e ítems (no la membresía), en todas sus compras.`],
          ["¿Cuándo llega?", "Queda pendiente al pagar y pasa a tu saldo cuando su pedido se entrega. Si se reembolsa, se anula."],
          ["¿En qué lo uso?", "En cualquier compra de Dussets: lo eliges al pagar."],
          ["¿Puedo usar mi código?", "No. Vale para cuentas nuevas de otras personas, antes de su primera compra."],
        ].map(([q, a]) => (
          <details key={q}><summary>{q} <ChevronDown size={16} aria-hidden="true" /></summary><p className="muted">{a}</p></details>
        ))}
      </section>
    </div>
  );
}
