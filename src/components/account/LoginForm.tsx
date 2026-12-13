"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Mail, KeyRound, ArrowRight } from "lucide-react";
import { apiFetch, useStore } from "@/features/store/StoreProvider";

/** Acceso con código de un solo uso. Lo que había en el carrito y en la compra se conserva. */
export function LoginForm({ compact = false, onDone }: { compact?: boolean; onDone?: () => void }) {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get("next");
  const safeNext = next && next.startsWith("/") && !next.startsWith("//") ? next : "/cuenta";
  const { refreshSession } = useStore();
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [demoCode, setDemoCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const sendCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const d = await apiFetch<{ demoCode: string | null }>("/api/auth/code", { email });
      setDemoCode(d.demoCode);
      setStep("code");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await apiFetch("/api/auth/verify", { email, code });
      await refreshSession();
      if (onDone) onDone();
      else router.push(safeNext);
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={`login ${compact ? "login--compact" : ""}`}>
      {!compact && (
        <header>
          <h1>Entra a tu cuenta de Dussets</h1>
          <p className="muted">Te enviamos un código a tu correo. Es tu cuenta de la tienda: no es tu cuenta de Roblox y nunca te pediremos la contraseña de Roblox.</p>
        </header>
      )}
      {step === "email" ? (
        <form onSubmit={sendCode} className="form">
          <label className="field">
            <span>Correo</span>
            <span className="input-icon">
              <Mail size={16} aria-hidden="true" />
              <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="tu@correo.com" data-autofocus />
            </span>
          </label>
          {error && <p className="field__error" role="alert">{error}</p>}
          <button className="btn btn--primary btn--block" disabled={busy}>
            {busy ? "Enviando…" : "Enviarme un código"} <ArrowRight size={16} className="arrow" aria-hidden="true" />
          </button>
        </form>
      ) : (
        <form onSubmit={verify} className="form">
          <p className="muted">Escribe el código que enviamos a <strong>{email}</strong>. Vence en 10 minutos.</p>
          {demoCode && (
            <p className="notice notice--demo" role="note">
              Demostración: no hay correo conectado, así que el código se muestra aquí: <strong>{demoCode}</strong>
            </p>
          )}
          <label className="field">
            <span>Código</span>
            <span className="input-icon">
              <KeyRound size={16} aria-hidden="true" />
              <input inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} required value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} placeholder="000000" autoFocus />
            </span>
          </label>
          {error && <p className="field__error" role="alert">{error}</p>}
          <button className="btn btn--primary btn--block" disabled={busy || code.length !== 6}>
            {busy ? "Comprobando…" : "Entrar"}
          </button>
          <button type="button" className="link-btn" onClick={() => { setStep("email"); setCode(""); }}>Usar otro correo</button>
        </form>
      )}
    </div>
  );
}
