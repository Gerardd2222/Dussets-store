"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { SocialButtons } from "./SocialButtons";
import { HumanCheck, type HumanFields } from "./HumanCheck";
import { Mail, KeyRound, ArrowRight, User, Lock, Eye, EyeOff, ArrowLeft, CheckCircle2, AtSign, Gift } from "lucide-react";
import { apiFetch, useStore } from "@/features/store/StoreProvider";
import { safeNextPath } from "@/lib/safeNext";

type Mode = "guest" | "login" | "register" | "forgot" | "code";

/** Fuerza orientativa de 0 a 4 para la barra; la validación real la hace el servidor. */
export function passwordStrength(p: string): number {
  let s = 0;
  if (p.length >= 8) s++;
  if (p.length >= 12) s++;
  if (/[a-z]/.test(p) && /[A-Z]/.test(p)) s++;
  if (/\d/.test(p) && /[^A-Za-z0-9]/.test(p)) s++;
  return Math.min(4, s);
}
const STRENGTH = ["Muy débil", "Débil", "Aceptable", "Buena", "Muy buena"];

export function PasswordInput({ value, onChange, autoComplete, label = "Contraseña", showMeter = false, id }: { value: string; onChange: (v: string) => void; autoComplete: string; label?: string; showMeter?: boolean; id?: string }) {
  const [show, setShow] = useState(false);
  const s = passwordStrength(value);
  return (
    <label className="field">
      <span>{label}</span>
      <span className="input-icon input-icon--action">
        <Lock size={16} aria-hidden="true" />
        <input id={id} type={show ? "text" : "password"} required autoComplete={autoComplete} value={value} onChange={(e) => onChange(e.target.value)} minLength={showMeter ? 8 : 1} maxLength={128} />
        <button type="button" className="input-action" onClick={() => setShow(!show)} aria-label={show ? "Ocultar contraseña" : "Mostrar contraseña"} aria-pressed={show}>
          {show ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
        </button>
      </span>
      {showMeter && value && (
        <span className="pw-meter" data-level={s}>
          <span className="pw-meter__bars" aria-hidden="true"><i /><i /><i /><i /></span>
          <span className="pw-meter__label">{STRENGTH[s]} · mínimo 8 caracteres</span>
        </span>
      )}
    </label>
  );
}

/**
 * Acceso a la cuenta de Dussets: correo o usuario + contraseña, crear cuenta, recuperar contraseña
 * y, como alternativa, código por correo. Lo que había en el carrito se conserva.
 */
export function LoginForm({ compact = false, guest = false, onDone, initialMode = guest ? "guest" : "login" }: { compact?: boolean; /** En la compra: permite seguir solo con el correo, sin registrarse. */ guest?: boolean; onDone?: () => void; initialMode?: Mode }) {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get("next");
  const safeNext = safeNextPath(next);
  const { refreshSession, invite } = useStore();
  const pct = invite ? `${(invite.discountBps / 100).toLocaleString("es-CO")} %` : "";
  const [mode, setMode] = useState<Mode>(params.get("modo") === "registro" ? "register" : initialMode);
  const [identifier, setIdentifier] = useState("");
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [terms, setTerms] = useState(false);
  const [codeStep, setCodeStep] = useState<"email" | "code">("email");
  const [code, setCode] = useState("");
  const [demoCode, setDemoCode] = useState<string | null>(null);
  const [human, setHuman] = useState<HumanFields>({ website: "", turnstileToken: "" });
  const [forgotSent, setForgotSent] = useState<{ demoLink: string | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const go = (m: Mode) => {
    setMode(m);
    setError(null);
    setPassword("");
    setForgotSent(null);
    setCodeStep("email");
  };

  const finish = async () => {
    await refreshSession();
    if (onDone) onDone();
    else router.push(safeNext);
    router.refresh();
  };

  const run = (fn: () => Promise<void>) => async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const login = run(async () => {
    await apiFetch("/api/auth/login", { identifier, password });
    await finish();
  });
  const register = run(async () => {
    await apiFetch("/api/auth/register", { email, username, password, acceptTerms: terms, ...human });
    await finish();
  });
  const buyAsGuest = run(async () => {
    await apiFetch("/api/auth/guest", { email, acceptTerms: terms, ...human });
    await finish();
  });
  const forgot = run(async () => {
    const d = await apiFetch<{ demoLink: string | null }>("/api/auth/forgot", { email, ...human });
    setForgotSent(d);
  });
  const sendCode = run(async () => {
    const d = await apiFetch<{ demoCode: string | null }>("/api/auth/code", { email, ...human });
    setDemoCode(d.demoCode);
    setCodeStep("code");
  });
  const verifyCode = run(async () => {
    await apiFetch("/api/auth/verify", { email, code });
    await finish();
  });

  const err = error && <p className="field__error" role="alert">{error}</p>;

  return (
    <div className={`login ${compact ? "login--compact" : ""}`}>
      {invite && (mode === "guest" || mode === "register") && (
        <div className="notice notice--ok">
          <p><Gift size={16} aria-hidden="true" /> <strong>Un amigo te invitó: {pct} menos en tu primera compra.</strong> {mode === "guest" ? "Es solo con cuenta; comprando solo con el correo no se aplica." : "Se aplica solo al crear tu cuenta."}</p>
          {mode === "guest" && <button type="button" className="btn btn--primary btn--sm" onClick={() => go("register")}>Crear cuenta y pagar {pct} menos</button>}
        </div>
      )}

      {mode === "guest" && (
        <>
          <SocialButtons />
          <form onSubmit={buyAsGuest} className="form">
            <label className="field">
              <span>Tu correo</span>
              <span className="input-icon">
                <Mail size={16} aria-hidden="true" />
                <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="tu@correo.com" />
              </span>
              <span className="field__hint">Revísalo bien: ahí te llega el enlace para seguir tu pedido.</span>
            </label>
            <label className="check">
              <input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} required />
              <span>Acepto los <Link href="/terminos" className="link" target="_blank">términos</Link> y la <Link href="/privacidad" className="link" target="_blank">política de privacidad y tratamiento de datos</Link>.</span>
            </label>
            <HumanCheck value={human} onChange={setHuman} />
            {err}
            <button className="btn btn--primary btn--block" disabled={busy || !terms}>{busy ? "Un momento…" : "Comprar solo con mi correo"} <ArrowRight size={16} className="arrow" aria-hidden="true" /></button>
            <p className="muted login__switch">¿Ya tienes cuenta? <button type="button" className="link-btn" onClick={() => go("login")}>Inicia sesión</button></p>
          </form>
        </>
      )}

      {(mode === "login" || mode === "register") && (
        <>
          {!compact && (
            <header className="login__head">
              <h1>{mode === "login" ? "Bienvenido de nuevo" : "Crea tu cuenta"}</h1>
              <p className="muted">
                {mode === "login" ? "Entra para comprar, ver tus pedidos y tu saldo." : "Con tu cuenta guardas tus pedidos, tu saldo y tus beneficios."} Es tu cuenta de la tienda: nunca te pediremos la contraseña de Roblox.
              </p>
            </header>
          )}
          <div className="seg" role="tablist" aria-label="Acceso">
            <button type="button" role="tab" aria-selected={mode === "login"} className={mode === "login" ? "is-on" : ""} onClick={() => go("login")}>Iniciar sesión</button>
            <button type="button" role="tab" aria-selected={mode === "register"} className={mode === "register" ? "is-on" : ""} onClick={() => go("register")}>Crear cuenta</button>
          </div>
          <SocialButtons />
        </>
      )}

      {mode === "login" && (
        <form onSubmit={login} className="form">
          <label className="field">
            <span>Correo o usuario</span>
            <span className="input-icon">
              <User size={16} aria-hidden="true" />
              <input required autoComplete="username" value={identifier} onChange={(e) => setIdentifier(e.target.value)} placeholder="tu@correo.com o tu usuario" data-autofocus autoCapitalize="off" spellCheck={false} />
            </span>
          </label>
          <PasswordInput value={password} onChange={setPassword} autoComplete="current-password" />
          <div className="login__row">
            <button type="button" className="link-btn" onClick={() => go("forgot")}>¿Olvidaste tu contraseña?</button>
          </div>
          {err}
          <button className="btn btn--primary btn--block" disabled={busy}>
            {busy ? "Entrando…" : "Iniciar sesión"} <ArrowRight size={16} className="arrow" aria-hidden="true" />
          </button>
          <div className="login__or"><span>o</span></div>
          <button type="button" className="btn btn--secondary btn--block" onClick={() => go("code")}>
            <Mail size={16} aria-hidden="true" /> Entrar con un código por correo
          </button>
          <p className="muted login__switch">¿No tienes cuenta? <button type="button" className="link-btn" onClick={() => go(guest ? "guest" : "register")}>{guest ? "Compra solo con tu correo" : "Créala gratis"}</button></p>
        </form>
      )}

      {mode === "register" && (
        <form onSubmit={register} className="form">
          <label className="field">
            <span>Correo</span>
            <span className="input-icon">
              <Mail size={16} aria-hidden="true" />
              <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="tu@correo.com" data-autofocus />
            </span>
          </label>
          <label className="field">
            <span>Usuario de la tienda</span>
            <span className="input-icon">
              <AtSign size={16} aria-hidden="true" />
              <input required autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="tu_usuario" minLength={3} maxLength={20} pattern="[a-zA-Z0-9][a-zA-Z0-9._]{2,19}" autoCapitalize="off" spellCheck={false} />
            </span>
            <span className="field__hint">3 a 20 caracteres: letras, números, punto o guion bajo. Sirve para entrar.</span>
          </label>
          <PasswordInput value={password} onChange={setPassword} autoComplete="new-password" showMeter />
          <label className="check">
            <input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} required />
            <span>Acepto los <Link href="/terminos" className="link" target="_blank">términos</Link> y la <Link href="/privacidad" className="link" target="_blank">política de privacidad y tratamiento de datos</Link>.</span>
          </label>
          <HumanCheck value={human} onChange={setHuman} />
          {err}
          <button className="btn btn--primary btn--block" disabled={busy || !terms}>
            {busy ? "Creando…" : "Crear cuenta"} <ArrowRight size={16} className="arrow" aria-hidden="true" />
          </button>
          <p className="muted login__switch">¿Ya tienes cuenta? <button type="button" className="link-btn" onClick={() => go("login")}>Inicia sesión</button></p>
        </form>
      )}

      {mode === "forgot" && (
        <div className="form">
          <button type="button" className="link-btn login__back" onClick={() => go("login")}><ArrowLeft size={15} aria-hidden="true" /> Volver</button>
          <header className="login__head">
            <h1 className={compact ? "h-sm" : ""}>Recupera tu contraseña</h1>
            <p className="muted">Escribe el correo de tu cuenta y te enviamos un enlace para crear una contraseña nueva. Vence en 30 minutos.</p>
          </header>
          {forgotSent ? (
            <div className="notice notice--ok" role="status">
              <p><CheckCircle2 size={16} aria-hidden="true" /> Si hay una cuenta con <strong>{email}</strong>, te llegará el enlace en unos minutos. Revisa también la carpeta de spam.</p>
              {forgotSent.demoLink && (
                <p className="notice notice--demo">
                  Demostración: no hay correo conectado, así que el enlace se muestra aquí: <a className="link" href={forgotSent.demoLink}>crear contraseña nueva</a>
                </p>
              )}
            </div>
          ) : (
            <form onSubmit={forgot} className="form">
              <label className="field">
                <span>Correo</span>
                <span className="input-icon">
                  <Mail size={16} aria-hidden="true" />
                  <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="tu@correo.com" autoFocus />
                </span>
              </label>
              <HumanCheck value={human} onChange={setHuman} />
              {err}
              <button className="btn btn--primary btn--block" disabled={busy}>{busy ? "Enviando…" : "Enviarme el enlace"}</button>
            </form>
          )}
        </div>
      )}

      {mode === "code" && (
        <div className="form">
          <button type="button" className="link-btn login__back" onClick={() => go("login")}><ArrowLeft size={15} aria-hidden="true" /> Volver</button>
          <header className="login__head">
            <h1 className={compact ? "h-sm" : ""}>Entrar con código</h1>
            <p className="muted">Te enviamos un código de 6 dígitos a tu correo. Si no tienes cuenta, se crea al entrar.</p>
          </header>
          {codeStep === "email" ? (
            <form onSubmit={sendCode} className="form">
              <label className="field">
                <span>Correo</span>
                <span className="input-icon">
                  <Mail size={16} aria-hidden="true" />
                  <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="tu@correo.com" autoFocus />
                </span>
              </label>
              <HumanCheck value={human} onChange={setHuman} />
              {err}
              <button className="btn btn--primary btn--block" disabled={busy}>
                {busy ? "Enviando…" : "Enviarme un código"} <ArrowRight size={16} className="arrow" aria-hidden="true" />
              </button>
            </form>
          ) : (
            <form onSubmit={verifyCode} className="form">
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
              {err}
              <button className="btn btn--primary btn--block" disabled={busy || code.length !== 6}>{busy ? "Comprobando…" : "Entrar"}</button>
              <button type="button" className="link-btn" onClick={() => { setCodeStep("email"); setCode(""); }}>Usar otro correo</button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}

/** Formulario del enlace de recuperación (/entrar/restablecer?token=…). */
export function ResetPasswordForm() {
  const router = useRouter();
  const params = useSearchParams();
  const token = params.get("token") ?? "";
  const { refreshSession } = useStore();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
    return (
      <div className="login">
        <header className="login__head">
          <h1>Enlace inválido</h1>
          <p className="muted">Este enlace no es válido o está incompleto. Pide uno nuevo.</p>
        </header>
        <Link href="/entrar" className="btn btn--primary btn--block">Ir a iniciar sesión</Link>
      </div>
    );
  }

  return (
    <div className="login">
      <header className="login__head">
        <h1>Crea una contraseña nueva</h1>
        <p className="muted">Al guardarla se cierran las demás sesiones abiertas de tu cuenta.</p>
      </header>
      <form
        className="form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (password !== confirm) {
            setError("Las contraseñas no coinciden.");
            return;
          }
          setBusy(true);
          setError(null);
          try {
            await apiFetch("/api/auth/reset", { token, password });
            await refreshSession();
            router.push("/cuenta");
            router.refresh();
          } catch (err) {
            setError((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <PasswordInput value={password} onChange={setPassword} autoComplete="new-password" label="Contraseña nueva" showMeter />
        <PasswordInput value={confirm} onChange={setConfirm} autoComplete="new-password" label="Repite la contraseña" />
        {error && <p className="field__error" role="alert">{error}</p>}
        <button className="btn btn--primary btn--block" disabled={busy}>{busy ? "Guardando…" : "Guardar y entrar"}</button>
      </form>
    </div>
  );
}
