"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Headphones, ArrowLeft, ArrowRight, Bot, ChevronRight, Coins, Gamepad2, HelpCircle, Home, Maximize2, MessageCircle, Minimize2, Plus, Search, Send, UserRound, X, BookOpen } from "lucide-react";
import { apiFetch, useStore } from "@/features/store/StoreProvider";
import { LoginForm } from "@/components/account/LoginForm";
import { HELP_ARTICLES, type HelpArticle } from "@/server/help/articles";
import type { Conversation } from "@/server/store";
import { DiscordIcon } from "@/components/account/SupportButtons";

type Tab = "home" | "messages" | "help";
type Info = { ai: boolean; model: string | null; helpVersion: string };

const QUICK_QUESTIONS = ["¿Cuánto cuestan 1.000 Robux?", "¿Cómo va mi pedido?", "¿Cuándo llegan mis Robux?", "¿Cómo pongo el precio exacto del pase?", "Robux pendientes", "Hablar con una persona"];
const FAQ_SLUGS = ["cuando-llega", "pago-y-entrega", "precio-exacto", "compra-por-grupo", "entrega-en-juego", "reembolsos", "seguridad"];
const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "");

function ArticleView({ a, onBack }: { a: HelpArticle; onBack: () => void }) {
  return (
    <div className="as-article">
      <button type="button" className="link-btn" onClick={onBack}><ArrowLeft size={14} aria-hidden="true" /> Volver</button>
      <h3>{a.title}</h3>
      <p className="muted">{a.summary}</p>
      {a.steps && <ol>{a.steps.map((s) => <li key={s}>{s}</li>)}</ol>}
      {a.body.map((p) => <p key={p}>{p}</p>)}
      <div className="as-links">
        {a.links?.map((l) => <a key={l.href} href={l.href} target={l.href.startsWith("http") ? "_blank" : undefined} rel="noopener noreferrer" className="link">{l.label}</a>)}
        <Link href={`/ayuda/${a.slug}`} className="link">Abrir la guía completa</Link>
      </div>
      {a.verifyCta && <Link href="/robux" className="btn btn--secondary btn--sm">Volver a verificar mi pase</Link>}
    </div>
  );
}

export function AssistantWidget() {
  const { user, catalog } = useStore();
  const discord = catalog.settings.community?.discordUrl ?? null;
  const always = /24 horas/i.test(catalog.settings.supportHours);
  const [open, setOpen] = useState(false);
  const [wide, setWide] = useState(false);
  const [tab, setTab] = useState<Tab>("home");
  const [info, setInfo] = useState<Info | null>(null);
  const [convs, setConvs] = useState<Conversation[]>([]);
  const [current, setCurrent] = useState<Conversation | null>(null);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [helpQ, setHelpQ] = useState("");
  const [article, setArticle] = useState<HelpArticle | null>(null);
  // El cliente pidió una persona antes de escribir: su primer mensaje abre la conversación ya con el equipo.
  const [wantHuman, setWantHuman] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<HTMLButtonElement>(null);

  const load = useCallback(async () => {
    try {
      const d = await apiFetch<{ info: Info; conversations: Conversation[] }>("/api/assistant");
      setInfo(d.info);
      setConvs(d.conversations);
      setCurrent((c) => (c ? (d.conversations.find((x) => x.id === c.id) ?? c) : c));
    } catch {
      /* sin conexión: el panel sigue mostrando las guías */
    }
  }, []);

  useEffect(() => {
    if (open) void load();
  }, [open, load, user]);

  useEffect(() => {
    const onEvent = (e: Event) => {
      const d = (e as CustomEvent<{ question?: string; tab?: string; human?: boolean }>).detail;
      const q = d?.question;
      setOpen(true);
      if (d?.tab === "mensajes") setTab("messages");
      if (d?.human) startHuman();
      if (q) {
        setDraft(q);
        setTab("messages");
        // Con «human», la conversación nueva ya va con el equipo: solo se deja el texto escrito.
        if (!d?.human) setCurrent(null);
      }
    };
    window.addEventListener("ds:assistant", onEvent);
    return () => window.removeEventListener("ds:assistant", onEvent);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        openerRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    window.setTimeout(() => panelRef.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus(), 40);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, tab]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [current?.messages.length, sending]);

  function startHuman() {
    setTab("messages");
    setWantHuman(true);
    setCurrent({ id: "", userId: "", createdAt: "", updatedAt: "", mode: "assistant", status: "open", orderCode: null, messages: [] });
  }

  const send = async (text: string) => {
    const t = text.trim();
    if (!t || sending) return;
    setSending(true);
    setErr(null);
    setTab("messages");
    try {
      const d = await apiFetch<{ conversation: Conversation }>("/api/assistant", { conversationId: current?.id || null, text: t, ...(wantHuman && !current?.id ? { human: true } : {}) });
      setCurrent(d.conversation);
      setWantHuman(false);
      setDraft("");
      void load();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setSending(false);
    }
  };

  const escalate = async () => {
    if (!current?.id) return startHuman();
    try {
      const d = await apiFetch<{ conversation: Conversation }>("/api/assistant/escalate", { conversationId: current.id });
      setCurrent(d.conversation);
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  const articles = helpQ.trim()
    ? HELP_ARTICLES.filter((a) => norm(`${a.title} ${a.summary} ${a.body.join(" ")}`).includes(norm(helpQ.trim())))
    : HELP_ARTICLES;
  const whoAnswers = current?.mode === "human" ? "Te responde una persona del equipo" : info?.ai ? "Responde un asistente con IA, usando nuestras guías y tus pedidos" : "Respuestas automáticas a partir de nuestras guías";

  return (
    <>
      <button ref={openerRef} type="button" className={`as-fab ${open ? "is-open" : ""}`} aria-expanded={open} aria-controls="asistente" aria-label={open ? "Cerrar asistente" : "Abrir asistente de Dussets"} onClick={() => setOpen((o) => !o)}>
        {open ? <X size={22} aria-hidden="true" /> : <MessageCircle size={22} aria-hidden="true" />}
      </button>
      {open && (
        <div ref={panelRef} id="asistente" className={`as ${wide ? "as--wide" : ""}`} role="dialog" aria-label="Asistente de Dussets">
          <header className="as__head">
            <strong><Bot size={17} aria-hidden="true" /> Asistente Dussets</strong>
            <div>
              <button type="button" className="icon-btn icon-btn--sm" aria-label={wide ? "Reducir" : "Ampliar"} onClick={() => setWide((w) => !w)}>{wide ? <Minimize2 size={15} aria-hidden="true" /> : <Maximize2 size={15} aria-hidden="true" />}</button>
              <button type="button" className="icon-btn icon-btn--sm" aria-label="Cerrar" onClick={() => { setOpen(false); openerRef.current?.focus(); }}><X size={16} aria-hidden="true" /></button>
            </div>
          </header>

          <div className="as__body">
            {tab === "home" && (
              <div className="as-home">
                <h2>Hola{user ? "" : ""}. ¿En qué te ayudamos?</h2>
                <form onSubmit={(e) => { e.preventDefault(); if (!user) { setTab("messages"); return; } setCurrent(null); void send(draft); }} className="as-ask">
                  <input data-autofocus value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Escribe tu pregunta…" aria-label="Tu pregunta" />
                  <button className="icon-btn" aria-label="Enviar"><Send size={16} aria-hidden="true" /></button>
                </form>
                <div className="as-contact">
                  <button type="button" className="as-contact__human" onClick={() => (user ? startHuman() : setTab("messages"))}>
                    <span className="as-contact__ic"><Headphones size={20} aria-hidden="true" /></span>
                    <span><strong>Hablar con una persona</strong><small>{always ? "Soporte real · 24/7" : catalog.settings.supportHours}</small></span>
                    <span className="as-contact__live" aria-hidden="true" />
                  </button>
                  {discord && (
                    <a href={discord} target="_blank" rel="noopener noreferrer" className="as-contact__discord">
                      <DiscordIcon size={18} /> <span>Únete a nuestro Discord</span> <ArrowRight size={14} aria-hidden="true" />
                    </a>
                  )}
                </div>
                <div className="as-quick">
                  <Link href="/robux" onClick={() => setOpen(false)}><Coins size={18} aria-hidden="true" /> Robux</Link>
                  <Link href="/juegos" onClick={() => setOpen(false)}><Gamepad2 size={18} aria-hidden="true" /> Juegos</Link>
                  <Link href="/juegos/blox-fruits" onClick={() => setOpen(false)}><Gamepad2 size={18} aria-hidden="true" /> Blox Fruits</Link>
                  <Link href={user ? "/cuenta/pedidos" : "/entrar?next=/cuenta/pedidos"} onClick={() => setOpen(false)}><UserRound size={18} aria-hidden="true" /> Mis pedidos</Link>
                </div>
                <p className="as-label">Preguntas frecuentes</p>
                <div className="as-faq">
                  {FAQ_SLUGS.map((s) => HELP_ARTICLES.find((a) => a.slug === s)).filter((a): a is HelpArticle => !!a).map((a) => (
                    <details key={a.slug}>
                      <summary>{a.title}</summary>
                      <p>{a.summary}</p>
                      <button type="button" className="link-btn" onClick={() => { setArticle(a); setTab("help"); }}>Leer la guía</button>
                    </details>
                  ))}
                </div>
                <Link href="/ayuda" className="as-center" onClick={() => setOpen(false)}><BookOpen size={16} aria-hidden="true" /> Centro de ayuda <ChevronRight size={15} aria-hidden="true" /></Link>
              </div>
            )}

            {tab === "messages" && (
              <div className="as-msgs">
                {!user ? (
                  <div className="as-login">
                    <p><strong>Entra para conversar</strong></p>
                    <p className="muted">Tus conversaciones y pedidos quedan guardados en tu cuenta y los recuperas al volver a entrar con tu correo.</p>
                    <LoginForm compact onDone={() => void load()} />
                  </div>
                ) : !current ? (
                  <div className="as-list">
                    <button type="button" className="btn btn--secondary btn--block" onClick={() => setCurrent({ id: "", userId: "", createdAt: "", updatedAt: "", mode: "assistant", status: "open", orderCode: null, messages: [] })}>
                      <Plus size={16} aria-hidden="true" /> Nueva conversación
                    </button>
                    {convs.length === 0 ? (
                      <p className="muted as-empty">Aún no tienes conversaciones.</p>
                    ) : (
                      <ul>
                        {convs.map((c) => (
                          <li key={c.id}>
                            <button type="button" onClick={() => setCurrent(c)}>
                              <span>{c.messages.find((m) => m.role === "user")?.text.slice(0, 60) ?? "Conversación"}</span>
                              <small className="muted">{new Date(c.updatedAt).toLocaleDateString("es-CO")} · {c.mode === "human" ? "Con el equipo" : "Asistente"}</small>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ) : (
                  <div className="as-chat">
                    <div className="as-chat__top">
                      <button type="button" className="link-btn" onClick={() => setCurrent(null)}><ArrowLeft size={14} aria-hidden="true" /> Conversaciones</button>
                      <span className="as-who">{whoAnswers}</span>
                    </div>
                    <div className="as-chat__log" aria-live="polite">
                      {current.messages.length === 0 && wantHuman && (
                        <div className="as-human-intro">
                          <span className="as-human-intro__ic"><Headphones size={20} aria-hidden="true" /></span>
                          <div>
                            <strong>Te atiende una persona del equipo</strong>
                            <p className="muted">Cuéntanos tu caso (y tu código DS-… si es un pedido). {always ? "Respondemos las 24 horas." : catalog.settings.supportHours}</p>
                          </div>
                        </div>
                      )}
                      {current.messages.length === 0 && !wantHuman && (
                        <>
                          <p className="muted as-empty">Pregunta por el precio de tus Robux, por un producto o por tu pedido.</p>
                          <div className="as-chips">
                            {QUICK_QUESTIONS.map((q) => <button key={q} type="button" onClick={() => (q === "Hablar con una persona" ? startHuman() : void send(q))} disabled={sending}>{q}</button>)}
                          </div>
                        </>
                      )}
                      {current.messages.map((m) => (
                        <div key={m.id} className={`msg msg--${m.role}`}>
                          {m.role === "agent" && <small className="msg__who">Equipo Dussets</small>}
                          {m.role === "assistant" && <small className="msg__who">{m.source === "ai" ? "Asistente (IA)" : "Respuesta automática"}</small>}
                          <p>{m.text}</p>
                          {m.links && m.links.length > 0 && (
                            <div className="msg__links">{m.links.map((l) => (/^https:\/\//.test(l.href)
                              ? <a key={l.href} href={l.href} target="_blank" rel="noopener noreferrer" className="link">{l.label} <ArrowRight size={12} aria-hidden="true" /></a>
                              : <Link key={l.href} href={l.href} className="link" onClick={() => setOpen(false)}>{l.label} <ArrowRight size={12} aria-hidden="true" /></Link>))}</div>
                          )}
                        </div>
                      ))}
                      {sending && <div className="msg msg--assistant"><p className="muted">Escribiendo…</p></div>}
                      <div ref={endRef} />
                    </div>
                    {err && <p className="field__error" role="alert">{err}</p>}
                    <form className="as-ask as-ask--chat" onSubmit={(e) => { e.preventDefault(); void send(draft); }}>
                      <input data-autofocus value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={wantHuman ? "Escribe tu caso para el equipo" : "Escribe un mensaje"} aria-label="Mensaje" maxLength={1000} />
                      <button className="icon-btn" aria-label="Enviar" disabled={sending}><Send size={16} aria-hidden="true" /></button>
                    </form>
                    {current.mode !== "human" && !wantHuman && (
                      <button type="button" className="as-human-bar" onClick={escalate}>
                        <Headphones size={16} aria-hidden="true" />
                        <span><strong>Hablar con una persona</strong><small>{always ? "Soporte real 24/7" : "Equipo de soporte"}</small></span>
                        <ChevronRight size={16} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {tab === "help" && (
              <div className="as-help">
                {article ? (
                  <ArticleView a={article} onBack={() => setArticle(null)} />
                ) : (
                  <>
                    <label className="field-search">
                      <Search size={15} aria-hidden="true" />
                      <input data-autofocus type="search" value={helpQ} onChange={(e) => setHelpQ(e.target.value)} placeholder="Buscar en la ayuda" aria-label="Buscar en la ayuda" />
                    </label>
                    <ul className="as-articles">
                      {articles.map((a) => (
                        <li key={a.slug}><button type="button" onClick={() => setArticle(a)}><strong>{a.title}</strong><small className="muted">{a.summary}</small></button></li>
                      ))}
                      {articles.length === 0 && <li className="muted">No hay guías sobre eso. Pregunta en Mensajes.</li>}
                    </ul>
                  </>
                )}
              </div>
            )}
          </div>

          <nav className="as__tabs" aria-label="Secciones del asistente">
            {([["home", "Inicio", Home], ["messages", "Mensajes", MessageCircle], ["help", "Ayuda", HelpCircle]] as const).map(([id, label, Icon]) => (
              <button key={id} type="button" aria-current={tab === id ? "page" : undefined} onClick={() => setTab(id)}>
                <Icon size={18} aria-hidden="true" />
                <span>{label}</span>
              </button>
            ))}
          </nav>
        </div>
      )}
    </>
  );
}
