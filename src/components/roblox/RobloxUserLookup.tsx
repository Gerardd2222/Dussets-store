"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Loader2, Search, UserX } from "lucide-react";
import { apiFetch } from "@/features/store/StoreProvider";

export type RobloxRecipient = { userId: number; username: string; displayName: string; avatarUrl: string | null; mode: "live" | "mock" };

// Mismas reglas que Roblox: 3 a 20 caracteres, letras, números y un guion bajo que no va al inicio ni al final.
const VALID = /^(?=.{3,20}$)[A-Za-z0-9]+(?:_[A-Za-z0-9]+)?$/;

/** Foto de perfil de Roblox (servida por nuestro servidor) con iniciales si no carga. */
export function RobloxAvatar({ r, size = 56 }: { r: { username: string; avatarUrl: string | null }; size?: number }) {
  const [broken, setBroken] = useState(false);
  if (!r.avatarUrl || broken) {
    return (
      <span className="avatar-img avatar-img--ph" style={{ width: size, height: size }} aria-hidden="true">
        {r.username.slice(0, 2).toUpperCase()}
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={r.avatarUrl} alt="" width={size} height={size} className="avatar-img" onError={() => setBroken(true)} />
  );
}

/**
 * Campo de usuario de Roblox: mientras la persona escribe, buscamos la cuenta y mostramos su foto
 * y nombre para que confirme que es la correcta antes de seguir.
 */
export function RobloxUserLookup({
  label,
  note,
  initial = "",
  onConfirm,
  compact = false,
}: {
  label: string;
  note?: string;
  initial?: string;
  onConfirm: (r: RobloxRecipient) => void;
  compact?: boolean;
}) {
  const [name, setName] = useState(initial);
  const [found, setFound] = useState<RobloxRecipient | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const seq = useRef(0);

  const lookup = async (value: string) => {
    const v = value.trim().replace(/^@/, "");
    const id = ++seq.current;
    if (!VALID.test(v)) {
      setFound(null);
      setBusy(false);
      setErr(v.length >= 3 ? "Ese no es un usuario válido de Roblox (3 a 20 letras o números, un guion bajo como máximo)." : null);
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      const d = await apiFetch<{ recipient: RobloxRecipient }>("/api/robux/recipient", { username: v });
      if (id !== seq.current) return; // llegó tarde: la persona siguió escribiendo
      setFound(d.recipient);
    } catch (e) {
      if (id !== seq.current) return;
      setFound(null);
      setErr((e as Error).message);
    } finally {
      if (id === seq.current) setBusy(false);
    }
  };

  // Búsqueda mientras escribe, con una pausa corta para no consultar Roblox en cada tecla.
  useEffect(() => {
    if (!name.trim()) {
      seq.current++;
      setFound(null);
      setErr(null);
      setBusy(false);
      return;
    }
    const t = setTimeout(() => void lookup(name), 450);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name]);

  return (
    <div className={`rlookup ${compact ? "rlookup--compact" : ""}`}>
      <form
        className="rcp__search"
        onSubmit={(e) => {
          e.preventDefault();
          if (found && found.username.toLowerCase() === name.trim().replace(/^@/, "").toLowerCase()) onConfirm(found);
          else void lookup(name);
        }}
      >
        <label className="field">
          <span>{label}</span>
          <span className="rlookup__input">
            <span className="rlookup__mini" aria-hidden="true">
              {found ? <RobloxAvatar r={found} size={28} /> : busy ? <Loader2 size={16} className="spin" /> : <Search size={16} />}
            </span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="usuario (sin @)"
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              required
              minLength={3}
              maxLength={21}
              aria-describedby="rlookup-status"
            />
          </span>
        </label>
        <button className="btn btn--secondary" disabled={busy}>
          {busy ? <Loader2 size={16} className="spin" aria-hidden="true" /> : <Search size={16} aria-hidden="true" />} Buscar
        </button>
      </form>
      {note && <p className="muted rcp__note">{note}</p>}

      <div id="rlookup-status" aria-live="polite">
        {busy && !found && (
          <div className="rcp__found rcp__found--loading">
            <span className="avatar-img avatar-img--ph skeleton" aria-hidden="true" />
            <div>
              <span className="skeleton skeleton--line" />
              <span className="skeleton skeleton--line skeleton--short" />
            </div>
            <span className="muted">Buscando en Roblox…</span>
          </div>
        )}
        {err && (
          <p className="rlookup__err" role="alert">
            <UserX size={16} aria-hidden="true" /> {err}
          </p>
        )}
        {found && (
          <div className={`rcp__found ${busy ? "is-stale" : ""}`}>
            <RobloxAvatar r={found} size={64} />
            <div>
              <strong>{found.displayName}</strong>
              <span className="muted">@{found.username}</span>
              {found.mode === "mock" && <span className="tag tag--demo">Simulación</span>}
            </div>
            <button type="button" className="btn btn--primary btn--sm" onClick={() => onConfirm(found)}>
              <Check size={15} aria-hidden="true" /> Es esta cuenta
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
