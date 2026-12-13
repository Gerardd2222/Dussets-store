"use client";

// Busca, verifica y ayuda a corregir el pase del destinatario. Siempre lo lee Roblox el servidor.
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ArrowRight, Check, Copy, ExternalLink, FlaskConical, Loader2, RefreshCw, ShieldQuestion, Ticket } from "lucide-react";
import { apiFetch } from "@/features/store/StoreProvider";
import { Robux } from "@/components/ui/RobuxIcon";
import { formatRobux } from "@/server/domain/money";
import type { RobloxRecipient } from "@/components/roblox/RobloxUserLookup";
import type { PassCandidate, VerificationResult } from "@/server/robux";

type Recipient = RobloxRecipient;

function CopyBtn({ text }: { text: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button type="button" className="mini-btn" onClick={() => navigator.clipboard?.writeText(text).then(() => { setOk(true); setTimeout(() => setOk(false), 1500); }).catch(() => {})}>
      {ok ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />} {ok ? "Copiado" : "Copiar"}
    </button>
  );
}

export function PassIcon({ src, size = 56 }: { src: string | null | undefined; size?: number }) {
  const [bad, setBad] = useState(false);
  if (!src || bad) return <span className="pass-ico pass-ico--ph" style={{ width: size, height: size }} aria-hidden="true"><Ticket size={size / 2.6} /></span>;
  // eslint-disable-next-line @next/next/no-img-element
  return <img className="pass-ico" src={src} alt="" width={size} height={size} onError={() => setBad(true)} />;
}

// ---------- Entrega por Gamepass: buscar, verificar y corregir el pase ----------

export function PassChecker({ net, recipient, onVerified }: { net: number; recipient: Recipient; onVerified: (v: VerificationResult) => void }) {
  const [state, setState] = useState<"searching" | "done" | "error">("searching");
  const [passes, setPasses] = useState<PassCandidate[]>([]);
  const [required, setRequired] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pasted, setPasted] = useState("");
  const [checking, setChecking] = useState<number | string | null>(null);
  const [last, setLast] = useState<VerificationResult | null>(null);
  const [lastTarget, setLastTarget] = useState<{ pass: number | string; universeId?: number } | null>(null);
  const [checks, setChecks] = useState(0);
  const [browse, setBrowse] = useState(false);

  const search = useCallback(async () => {
    setState("searching");
    setErr(null);
    try {
      const d = await apiFetch<{ required: number; passes: PassCandidate[] }>("/api/robux/passes", { recipientUserId: recipient.userId, net });
      setPasses(d.passes);
      setRequired(d.required);
      setState("done");
    } catch (e) {
      setErr((e as Error).message);
      setState("error");
    }
  }, [recipient.userId, net]);

  useEffect(() => {
    void search();
  }, [search]);

  const verify = async (pass: number | string, universeId?: number) => {
    setChecking(pass);
    setErr(null);
    setLastTarget({ pass, universeId });
    try {
      const v = await apiFetch<VerificationResult>("/api/robux/verify", { recipientUserId: recipient.userId, net, pass, universeId });
      setLast(v);
      setChecks((c) => c + 1);
      if (v.status === "valid") onVerified(v);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setChecking(null);
    }
  };

  const good = passes.find((p) => p.problems.length === 0);
  // Si no hay uno correcto, el más cercano al precio pedido (probablemente el que creó para esto).
  const closest = !good && required != null
    ? [...passes].filter((p) => p.priceInRobux != null).sort((a, b) => Math.abs(a.priceInRobux! - required) - Math.abs(b.priceInRobux! - required))[0]
    : undefined;
  const mock = last?.mode === "mock" || recipient.mode === "mock";

  return (
    <div className="gp2">
      {mock && <p className="notice notice--demo"><FlaskConical size={15} aria-hidden="true" /> Simulación de Roblox: los pases de este usuario son de prueba.</p>}

      {required != null && (
        <div className="gp2__req">
          <span>Tu pase debe costar exactamente</span>
          <strong><Robux amount={required} size={18} /></strong>
          <CopyBtn text={String(required)} />
        </div>
      )}

      {state === "searching" && <p className="gp__status"><Loader2 size={16} className="spin" aria-hidden="true" /> Buscando los pases de @{recipient.username}…</p>}
      {state === "error" && (
        <div className="notice notice--bad" role="alert">
          <p>{err}</p>
          <button type="button" className="btn btn--secondary btn--sm" onClick={search}><RefreshCw size={14} aria-hidden="true" /> Reintentar</button>
        </div>
      )}

      {/* Última verificación con problemas: siempre leída de Roblox por el servidor */}
      {last && last.status !== "valid" && (
        <div className="verify-bad" role="alert">
          <div className="verify-bad__head">
            <PassIcon src={last.pass.iconUrl} size={44} />
            <strong>{last.pass.name}</strong>
            <span className="muted">Verificado {checks > 1 ? `${checks} veces` : "1 vez"}</span>
          </div>
          {last.problems.includes("price_too_low") || last.problems.includes("price_too_high") ? (
            <dl className="price-cmp">
              <div><dt>Precio actual</dt><dd className="is-bad"><Robux amount={last.observed} size={18} /></dd></div>
              <div><dt>Precio requerido</dt><dd><Robux amount={last.required} size={18} /> <CopyBtn text={String(last.required)} /></dd></div>
            </dl>
          ) : null}
          <ul className="verify-bad__list">{last.problemText.map((t) => <li key={t}>{t}</li>)}</ul>
          <ol className="dash-steps">
            <li>Toca <strong>Cambiar precio en Roblox</strong>: se abre la página de ventas de este pase en el Creator Hub.</li>
            <li>Activa <strong>Item for Sale</strong> y escribe <strong>{formatRobux(last.required)}</strong>. Desactiva Regional Pricing.</li>
            <li>Guarda y vuelve aquí: <strong>Ya lo cambié, verificar</strong>.</li>
          </ol>
          <div className="btn-row">
            <a href={last.editUrl} target="_blank" rel="noopener noreferrer" className="btn btn--secondary"><ExternalLink size={15} aria-hidden="true" /> Cambiar precio en Roblox</a>
            <button type="button" className="btn btn--primary" disabled={checking !== null} onClick={() => lastTarget && verify(lastTarget.pass, lastTarget.universeId)}>
              {checking !== null ? <Loader2 size={16} className="spin" aria-hidden="true" /> : <RefreshCw size={16} aria-hidden="true" />} Ya lo cambié, verificar
            </button>
          </div>
          <p className="muted">Roblox puede tardar unos segundos en mostrar el precio nuevo. No avanzamos hasta leer el precio correcto.</p>
          {last.mode === "mock" && (
            <button type="button" className="link-btn" onClick={() => apiFetch("/api/robux/mock-price", { passId: last.pass.passId, price: last.required }).catch(() => {})}>
              Simulación: hacer como si cambiara el precio en Roblox
            </button>
          )}
        </div>
      )}

      {state === "done" && !last && !browse && (good || closest) && (() => {
        const p = (good ?? closest)!;
        return (
          <div className={`pcheck ${good ? "" : "pcheck--warn"}`}>
            <h3>{good ? "Este pase sirve" : "Este pase tiene otro precio"}</h3>
            <div className="pcheck__card">
              <PassIcon src={p.iconUrl} size={60} />
              <div>
                <strong>{p.name}</strong>
                <small className="muted">En {p.experienceName} · de @{recipient.username}</small>
              </div>
            </div>
            <div className="pcheck__price">
              <span>Precio</span>
              <span className={good ? "is-ok" : "is-bad"}><Robux amount={p.priceInRobux} size={17} /> {good ? <><Check size={15} aria-hidden="true" /> Correcto</> : <>· debe ser {formatRobux(required ?? 0)}</>}</span>
            </div>
            {good ? (
              <>
                <p className="muted">No borres el pase ni le cambies el precio hasta recibir tus Robux.</p>
                <button type="button" className="btn btn--primary btn--block" disabled={checking !== null} onClick={() => verify(p.passId, p.universeId)}>
                  {checking === p.passId ? <Loader2 size={16} className="spin" aria-hidden="true" /> : null} Confirmar este pase <ArrowRight size={16} aria-hidden="true" />
                </button>
              </>
            ) : (
              <div className="btn-row">
                <a href={p.salesUrl} target="_blank" rel="noopener noreferrer" className="btn btn--secondary"><ExternalLink size={15} aria-hidden="true" /> Cambiar precio en Roblox</a>
                <button type="button" className="btn btn--primary" disabled={checking !== null} onClick={() => verify(p.passId, p.universeId)}>
                  {checking === p.passId ? <Loader2 size={16} className="spin" aria-hidden="true" /> : <RefreshCw size={16} aria-hidden="true" />} Ya lo cambié, verificar
                </button>
              </div>
            )}
            <button type="button" className="link-btn pcheck__other" onClick={() => setBrowse(true)}>Usar otro pase</button>
          </div>
        );
      })()}

      {state === "done" && !last && (browse || (!good && !closest)) && (
        passes.length ? (
          <div className="gp__list">
            <p className="muted">Pases públicos de @{recipient.username}. Elige el que creaste para este pedido:</p>
            <ul>
              {passes.slice(0, 12).map((p) => (
                <li key={p.passId} className={`gp__item ${p.problems.length ? "" : "is-good"}`}>
                  <PassIcon src={p.iconUrl} size={40} />
                  <div>
                    <strong>{p.name}</strong>
                    <small className="muted">{p.experienceName} · {p.priceInRobux != null ? <Robux amount={p.priceInRobux} size={12} /> : "sin precio"} {p.isForSale ? "" : "· no está a la venta"}</small>
                    {p.problems.length > 0 && <small className="is-warn">{p.problemText[0]}</small>}
                  </div>
                  <button type="button" className="btn btn--secondary btn--sm" disabled={checking !== null} onClick={() => verify(p.passId, p.universeId)}>
                    {checking === p.passId ? <Loader2 size={14} className="spin" aria-hidden="true" /> : null} Usar
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="gp__none">
            <strong>@{recipient.username} todavía no tiene un pase público</strong>
            <ol className="dash-steps">
              <li>Abre el Creator Hub → Creations → tu experiencia → Monetization → Passes → <strong>Create a Pass</strong>.</li>
              <li>En Sales activa <strong>Item for Sale</strong> con el precio de arriba y desactiva Regional Pricing.</li>
              <li>Vuelve y toca <strong>Ya lo creé, buscar de nuevo</strong>.</li>
            </ol>
            <div className="btn-row">
              <a href="https://create.roblox.com/dashboard/creations" target="_blank" rel="noopener noreferrer" className="btn btn--secondary"><ExternalLink size={15} aria-hidden="true" /> Abrir Creator Hub</a>
              <button type="button" className="btn btn--primary" onClick={search}><RefreshCw size={15} aria-hidden="true" /> Ya lo creé, buscar de nuevo</button>
            </div>
            <Link href="/ayuda/crear-pase" target="_blank" className="link">Guía con imágenes</Link>
          </div>
        )
      )}

      <details className="gp2__paste">
        <summary>¿Tienes el enlace o el número del pase?</summary>
        <form className="gp__paste" onSubmit={(e) => { e.preventDefault(); if (pasted.trim()) void verify(pasted.trim()); }}>
          <label className="field">
            <span>Enlace o número del pase</span>
            <input value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder="https://www.roblox.com/game-pass/…" />
          </label>
          <button className="btn btn--secondary" disabled={checking !== null || !pasted.trim()}>Verificar</button>
        </form>
      </details>
      {err && state !== "error" && <p className="field__error" role="alert">{err}</p>}
      <p className="notice notice--warn">
        <ShieldQuestion size={15} aria-hidden="true" /> Precio regional (Managed Pricing): Roblox no deja comprobarlo desde fuera. Desactívalo en tu pase; si al comprar vemos otro precio, no compramos y te avisamos sin cobrar otra vez.
      </p>
    </div>
  );
}

