"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useMemo, useState } from "react";
import { BadgeCheck, CheckCircle2, MessageSquarePlus, Star } from "lucide-react";
import { apiFetch, useStore } from "@/features/store/StoreProvider";
import { LoginForm } from "@/components/account/LoginForm";
import type { PublicReview } from "@/server/services";

type Reviewable = { code: string; label: string; image: string | null; at: string };

function Stars({ n, size = 16 }: { n: number; size?: number }) {
  return (
    <span className="stars-row" aria-label={`${n} de 5 estrellas`}>
      {[1, 2, 3, 4, 5].map((i) => <Star key={i} size={size} className={i <= n ? "is-on" : ""} aria-hidden="true" />)}
    </span>
  );
}

function WriteReview({ onSent }: { onSent: () => void }) {
  const { user, sessionLoaded } = useStore();
  const [orders, setOrders] = useState<Reviewable[]>([]);
  const [order, setOrder] = useState<string>("");
  const [rating, setRating] = useState(5);
  const [hover, setHover] = useState(0);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!user) return;
    apiFetch<{ orders: Reviewable[] }>("/api/reviews/mine").then((d) => { setOrders(d.orders); setOrder(d.orders[0]?.code ?? ""); }).catch(() => {});
  }, [user]);

  if (!sessionLoaded) return null;
  if (!user) {
    return (
      <div className="card wr">
        <h2><MessageSquarePlus size={22} aria-hidden="true" /> Escribe tu reseña</h2>
        <p className="muted">Entra a tu cuenta para dejar tu reseña. Si compraste, la marcamos como compra verificada.</p>
        <LoginForm compact onDone={() => {}} />
      </div>
    );
  }
  if (msg?.ok) {
    return (
      <div className="card wr wr--done">
        <CheckCircle2 size={34} aria-hidden="true" />
        <h2>¡Gracias por tu reseña!</h2>
        <p className="muted">{msg.text}</p>
      </div>
    );
  }
  return (
    <form
      className="card wr"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setMsg(null);
        try {
          const r = await apiFetch<{ verified: boolean }>("/api/reviews", { orderCode: order || null, rating, comment });
          setMsg({ ok: true, text: `La revisamos antes de publicarla (normalmente el mismo día).${r.verified ? " Aparecerá como compra verificada." : ""}` });
          onSent();
        } catch (err) {
          setMsg({ ok: false, text: (err as Error).message });
        } finally {
          setBusy(false);
        }
      }}
    >
      <h2><MessageSquarePlus size={22} aria-hidden="true" /> Escribe tu reseña</h2>
      <label className="field">
        <span>¿Sobre qué compra?</span>
        <select value={order} onChange={(e) => setOrder(e.target.value)}>
          {orders.map((o) => <option key={o.code} value={o.code}>{o.code} · {o.label}</option>)}
          <option value="">Reseña general de la tienda (sin compra verificada)</option>
        </select>
        <span className="field__hint">{orders.length ? "Los pedidos entregados aparecen como compra verificada." : "Cuando tengas un pedido entregado, podrás reseñarlo como compra verificada."}</span>
      </label>
      <div className="field">
        <span>Tu calificación</span>
        <div className="stars-pick" role="radiogroup" aria-label="Calificación" onMouseLeave={() => setHover(0)}>
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} estrellas`} className={n <= (hover || rating) ? "is-on" : ""} onClick={() => setRating(n)} onMouseEnter={() => setHover(n)}>
              <Star size={30} aria-hidden="true" />
            </button>
          ))}
          <span className="muted">{["", "Mala", "Regular", "Buena", "Muy buena", "Excelente"][hover || rating]}</span>
        </div>
      </div>
      <label className="field">
        <span>Tu comentario</span>
        <textarea value={comment} onChange={(e) => setComment(e.target.value)} minLength={10} maxLength={280} required rows={4} placeholder="¿Cómo fue tu compra? ¿Llegó a tiempo?" />
        <span className="field__hint">{comment.length}/280 · No incluyas contraseñas ni datos personales.</span>
      </label>
      {msg && !msg.ok && <p className="field__error" role="alert">{msg.text}</p>}
      <button className="btn btn--primary" disabled={busy || comment.trim().length < 10}>{busy ? "Enviando…" : "Publicar reseña"}</button>
    </form>
  );
}

export function ReviewsPage({ reviews }: { reviews: PublicReview[] }) {
  const [filter, setFilter] = useState<number | null>(null);
  const [sent, setSent] = useState(false);
  const avg = reviews.length ? reviews.reduce((s, r) => s + r.rating, 0) / reviews.length : 0;
  const dist = [5, 4, 3, 2, 1].map((n) => ({ n, c: reviews.filter((r) => r.rating === n).length }));
  const shown = useMemo(() => reviews.filter((r) => filter == null || r.rating === filter).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)), [reviews, filter]);

  return (
    <div className="rv">
      <header className="rv__head card">
        <div className="rv__score">
          <strong>{reviews.length ? avg.toLocaleString("es-CO", { maximumFractionDigits: 1 }) : "—"}</strong>
          <Stars n={Math.round(avg)} size={20} />
          <span className="muted">{reviews.length} {reviews.length === 1 ? "reseña" : "reseñas"}</span>
        </div>
        <div className="rv__dist">
          {dist.map(({ n, c }) => (
            <button key={n} type="button" className={`rv__bar ${filter === n ? "is-on" : ""}`} onClick={() => setFilter(filter === n ? null : n)} aria-pressed={filter === n}>
              <span>{n} <Star size={12} aria-hidden="true" /></span>
              <span className="rv__track"><i style={{ width: `${reviews.length ? (c / reviews.length) * 100 : 0}%` }} /></span>
              <span className="muted">{c}</span>
            </button>
          ))}
        </div>
        <div className="rv__intro">
          <h1>Reseñas</h1>
          <p className="muted">Todas pasan por revisión antes de publicarse. Las de compra verificada vienen de un pedido entregado.</p>
          {reviews.some((r) => r.demo) && <p className="tag tag--demo">Incluye reseñas de demostración</p>}
          <a href="#escribir" className="btn btn--secondary rv__write"><MessageSquarePlus size={18} aria-hidden="true" /> Escribir reseña</a>
        </div>
      </header>

      <div className="rv__grid">
        <section className="rv__list" aria-label="Reseñas publicadas">
          {filter != null && <button type="button" className="chip is-on" onClick={() => setFilter(null)}>{filter} estrellas · quitar filtro</button>}
          {shown.length ? (
            shown.map((r) => (
              <article key={r.id} className="rvc card">
                <header>
                  <span className="rvc__av" aria-hidden="true">{r.name.slice(0, 2).toUpperCase()}</span>
                  <div>
                    <strong>{r.name}</strong>
                    <small className="muted">{new Date(r.createdAt).toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric" })}</small>
                  </div>
                  <Stars n={r.rating} />
                </header>
                <p>{r.comment}</p>
                <footer>
                  {r.verified ? <span className="rvc__ok"><BadgeCheck size={14} aria-hidden="true" /> Compra verificada</span> : <span className="muted">Sin compra verificada</span>}
                  {r.demo && <span className="tag tag--demo">Demo</span>}
                  {r.gameSlug && <Link href={`/juegos/${r.gameSlug}`} className="rvc__game"><Image src={`/catalog/${r.gameSlug}/icono.webp`} alt="" width={20} height={20} /> Ver juego</Link>}
                </footer>
              </article>
            ))
          ) : (
            <p className="muted">Todavía no hay reseñas{filter != null ? " con esa calificación" : ""}. ¡Sé el primero!</p>
          )}
        </section>
        <aside className="rv__side" id="escribir">
          <WriteReview onSent={() => setSent(true)} />
          {sent && <p className="muted">Tu reseña aparecerá aquí cuando la aprobemos.</p>}
        </aside>
      </div>
    </div>
  );
}
