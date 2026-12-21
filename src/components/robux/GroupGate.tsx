"use client";

import Image from "next/image";
import { useCallback, useEffect, useState } from "react";
import { ArrowUpRight, CheckCircle2, Clock, Loader2, RefreshCw } from "lucide-react";
import { apiFetch } from "@/features/store/StoreProvider";
import { GROUP_WAIT_DAYS, ROBLOX_GROUPS, type GroupEligibility } from "@/server/domain/groups";

const day = (iso: string) => new Date(iso).toLocaleDateString("es-CO", { day: "numeric", month: "long" });

/** Grupos desde los que entregamos: foto, nombre y botón para unirse en Roblox. */
export function GroupLinks() {
  return (
    <div className="rgroups">
      {ROBLOX_GROUPS.map((g) => (
        <a key={g.id} className="rgroup" href={g.url} target="_blank" rel="noopener noreferrer">
          <Image src={g.image} alt="" width={56} height={56} className="rgroup__img" />
          <span className="rgroup__txt"><strong>{g.name}</strong><small>Grupo de Dussets en Roblox</small></span>
          <span className="rgroup__cta">Unirme <ArrowUpRight size={15} aria-hidden="true" /></span>
        </a>
      ))}
      <p className="rgroups__soon">Más adelante abriremos más grupos. Entra a este desde ya para ir sumando tus {GROUP_WAIT_DAYS} días.</p>
    </div>
  );
}

export interface GroupCheck {
  data: GroupEligibility | null;
  loading: boolean;
  err: string | null;
  retry: () => void;
}

/** Pregunta al servidor si la cuenta cumple el tiempo en el grupo. El servidor lo vuelve a exigir al cobrar. */
export function useGroupCheck(userId: number | null): GroupCheck {
  const [data, setData] = useState<GroupEligibility | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    setData(null);
    setErr(null);
    setLoading(false);
    if (!userId) return;
    let off = false;
    setLoading(true);
    apiFetch<{ group: GroupEligibility }>("/api/robux/group", { userId })
      .then((d) => { if (!off) setData(d.group); })
      .catch((e) => { if (!off) setErr((e as Error).message); })
      .finally(() => { if (!off) setLoading(false); });
    return () => { off = true; };
  }, [userId, n]);
  return { data, loading, err, retry: useCallback(() => setN((x) => x + 1), []) };
}

export function GroupGate({ username, check, onUseGamepass }: { username: string | null; check: GroupCheck; onUseGamepass: () => void }) {
  const { data, loading, err, retry } = check;
  if (data?.status === "ready") {
    return <p className="ggate ggate--ok" role="status"><CheckCircle2 size={18} aria-hidden="true" /> <span><strong>@{username} ya cumple los {GROUP_WAIT_DAYS} días.</strong> Puedes comprar. No salgas del grupo hasta recibir tus Robux.</span></p>;
  }
  return (
    <div className="ggate-wrap">
      <p className="muted">Roblox solo permite enviar Robux a quien lleva {GROUP_WAIT_DAYS} días en el grupo. Por eso revisamos tu cuenta antes de cobrarte.</p>
      <GroupLinks />
      <div aria-live="polite">
        {loading ? (
          <p className="ggate"><Loader2 size={18} className="spin" aria-hidden="true" /> <span>Revisando si @{username} está en el grupo…</span></p>
        ) : err ? (
          <p className="ggate ggate--wait"><Clock size={18} aria-hidden="true" /> <span>{err}</span></p>
        ) : data?.status === "waiting" ? (
          <p className="ggate ggate--wait">
            <Clock size={18} aria-hidden="true" />
            <span>
              <strong>Faltan {data.daysLeft} {data.daysLeft === 1 ? "día" : "días"}: podrás comprar desde el {day(data.readyAt!)}.</strong>{" "}
              {data.exact ? `@${username} entró al grupo el ${day(data.since!)}.` : `Contamos desde el ${day(data.since!)}, cuando vimos a @${username} en el grupo. Si entraste antes, escríbenos por el chat.`} Si te sales, el conteo vuelve a empezar.
            </span>
          </p>
        ) : data ? (
          <p className="ggate ggate--wait"><Clock size={18} aria-hidden="true" /> <span><strong>@{username} todavía no está en el grupo.</strong> Únete hoy y podrás comprar por Grupo en {GROUP_WAIT_DAYS} días.</span></p>
        ) : (
          <p className="muted">Cuando elijas la cuenta de Roblox, te decimos si ya puede comprar.</p>
        )}
      </div>
      {username && !loading && (data || err) && (
        <div className="btn-row">
          <button type="button" className="btn btn--primary" onClick={onUseGamepass}>Los quiero ya: usar Gamepass</button>
          <button type="button" className="btn btn--secondary" onClick={retry}><RefreshCw size={15} aria-hidden="true" /> Revisar de nuevo</button>
        </div>
      )}
    </div>
  );
}
