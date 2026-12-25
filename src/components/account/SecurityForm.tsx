"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2 } from "lucide-react";
import { apiFetch } from "@/features/store/StoreProvider";
import { PasswordInput } from "./LoginForm";

/** Usuario de la tienda y contraseña. Las cuentas creadas con código pueden ponerse una contraseña aquí. */
export function SecurityForm({ username: initialUsername, hasPassword }: { username: string | null; hasPassword: boolean }) {
  const router = useRouter();
  const [username, setUsername] = useState(initialUsername ?? "");
  const [uMsg, setUMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [pMsg, setPMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  return (
    <div className="sec-grid">
      <form
        className="form"
        onSubmit={async (e) => {
          e.preventDefault();
          setUMsg(null);
          try {
            await apiFetch("/api/me/username", { username });
            setUMsg({ ok: true, text: "Usuario guardado. Ya puedes entrar con él." });
            router.refresh();
          } catch (err) {
            setUMsg({ ok: false, text: (err as Error).message });
          }
        }}
      >
        <h3>Usuario</h3>
        <label className="field">
          <span>Usuario de la tienda</span>
          <input value={username} onChange={(e) => setUsername(e.target.value)} minLength={3} maxLength={20} required autoComplete="username" autoCapitalize="off" spellCheck={false} />
          <span className="field__hint">Sirve para iniciar sesión. No es tu usuario de Roblox.</span>
        </label>
        {uMsg && <p className={uMsg.ok ? "field__ok" : "field__error"} role="status">{uMsg.ok && <CheckCircle2 size={14} aria-hidden="true" />} {uMsg.text}</p>}
        <button className="btn btn--secondary">Guardar usuario</button>
      </form>

      <form
        className="form"
        onSubmit={async (e) => {
          e.preventDefault();
          setPMsg(null);
          if (password !== confirm) {
            setPMsg({ ok: false, text: "Las contraseñas no coinciden." });
            return;
          }
          setBusy(true);
          try {
            await apiFetch("/api/me/password", { current: hasPassword ? current : undefined, password });
            setPMsg({ ok: true, text: "Contraseña guardada. Cerramos las demás sesiones de tu cuenta." });
            setCurrent("");
            setPassword("");
            setConfirm("");
            router.refresh();
          } catch (err) {
            setPMsg({ ok: false, text: (err as Error).message });
          } finally {
            setBusy(false);
          }
        }}
      >
        <h3>{hasPassword ? "Cambiar contraseña" : "Crear contraseña"}</h3>
        {!hasPassword && <p className="muted">Tu cuenta no tiene contraseña: entras con Google, Discord o un código por correo. Ponle una contraseña para entrar también con tu correo o usuario.</p>}
        {hasPassword && <PasswordInput value={current} onChange={setCurrent} autoComplete="current-password" label="Contraseña actual" />}
        <PasswordInput value={password} onChange={setPassword} autoComplete="new-password" label="Contraseña nueva" showMeter />
        <PasswordInput value={confirm} onChange={setConfirm} autoComplete="new-password" label="Repite la contraseña" />
        {pMsg && <p className={pMsg.ok ? "field__ok" : "field__error"} role="status">{pMsg.ok && <CheckCircle2 size={14} aria-hidden="true" />} {pMsg.text}</p>}
        <button className="btn btn--primary" disabled={busy}>{busy ? "Guardando…" : "Guardar contraseña"}</button>
      </form>
      <OtherDevices />
    </div>
  );
}

function OtherDevices() {
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="other-devices">
      <h3>Otros dispositivos</h3>
      <p className="muted">¿Entraste en un computador ajeno o perdiste el celular? Cierra tu cuenta en todos los demás lugares; aquí sigues dentro.</p>
      <button
        type="button"
        className="btn btn--secondary"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            const r = await apiFetch<{ closed: number }>("/api/me/sessions", {});
            setMsg(r.closed ? `Listo: cerramos ${r.closed} ${r.closed === 1 ? "sesión" : "sesiones"}.` : "No había otras sesiones abiertas.");
          } catch (e) {
            setMsg((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        Cerrar sesión en los demás dispositivos
      </button>
      {msg && <p className="field__ok" role="status">{msg}</p>}
    </div>
  );
}
