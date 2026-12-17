"use client";

import { useState } from "react";
import { Download, Trash2 } from "lucide-react";
import { apiFetch } from "@/features/store/StoreProvider";

/** Derechos sobre tus datos: descargarlos y eliminar la cuenta. */
export function PrivacyForm({ hasPassword }: { hasPassword: boolean }) {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const remove = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await apiFetch("/api/me/delete", { confirm, ...(hasPassword ? { password } : {}) });
      window.location.href = "/?cuenta=eliminada";
    } catch (e2) {
      setErr((e2 as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="privacy">
      <p className="muted">Puedes descargar todo lo que guardamos de tu cuenta o pedir que la eliminemos. Más detalles en la <a className="link" href="/privacidad">política de privacidad</a>.</p>
      <div className="btn-row">
        <a className="btn btn--secondary" href="/api/me/export" download><Download size={16} aria-hidden="true" /> Descargar mis datos</a>
        {!open && <button type="button" className="btn btn--ghost-danger" onClick={() => setOpen(true)}><Trash2 size={16} aria-hidden="true" /> Eliminar mi cuenta</button>}
      </div>
      {open && (
        <form className="privacy__delete" onSubmit={remove}>
          <p><strong>Esto no se puede deshacer.</strong> Borramos tu correo, usuario, contraseña, conversaciones y saldo. Los pedidos ya hechos se conservan sin tus datos de contacto, porque la ley contable nos obliga a guardarlos.</p>
          <label className="field">
            <span>Escribe ELIMINAR para confirmar</span>
            <input value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" />
          </label>
          {hasPassword && (
            <label className="field">
              <span>Tu contraseña</span>
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
            </label>
          )}
          {err && <p className="field__error" role="alert">{err}</p>}
          <div className="btn-row">
            <button className="btn btn--danger" disabled={busy || confirm !== "ELIMINAR"}>{busy ? "Eliminando…" : "Eliminar mi cuenta"}</button>
            <button type="button" className="btn btn--secondary" onClick={() => setOpen(false)}>Cancelar</button>
          </div>
        </form>
      )}
    </div>
  );
}
