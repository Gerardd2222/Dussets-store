"use client";

import { useRef, useState, type ReactNode } from "react";
import { ImagePlus, Loader2, X } from "lucide-react";

export interface Photo { id: string; at: string }
export type SendPhoto = (init: RequestInit, ok: string) => Promise<boolean>;

const MAX = 6;

/** Fotos de una entrega en el panel: elegir, pegar (Ctrl+V, también dentro de la nota) o quitar. */
export function DeliveryPhotos({ code, lineId, photos, send, children }: { code: string; lineId: string; photos: Photo[]; send: SendPhoto; children?: ReactNode }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const upload = async (files: File[]) => {
    const images = files.filter((f) => f.type.startsWith("image/")).slice(0, MAX - photos.length);
    if (!images.length || busy) return;
    setBusy(true);
    for (const f of images) {
      const body = new FormData();
      body.set("code", code);
      body.set("lineId", lineId);
      body.set("photo", f);
      if (!(await send({ method: "POST", body }, "Foto agregada"))) break;
    }
    setBusy(false);
  };

  return (
    <div className="dphotos-wrap" onPaste={(e) => { const f = [...e.clipboardData.files]; if (f.length) { e.preventDefault(); void upload(f); } }}>
      {children}
      <div className="dphotos">
      {photos.map((p, i) => (
        <span key={p.id} className="dphotos__item">
          {/* Foto privada: necesita la sesión, por eso no usa next/image. */}
          <a href={`/api/orders/${code}/photos/${p.id}`} target="_blank" rel="noopener"><img src={`/api/orders/${code}/photos/${p.id}`} alt={`Foto ${i + 1} de la entrega`} /></a>
          <button
            type="button"
            aria-label={`Quitar la foto ${i + 1}`}
            onClick={() => { if (window.confirm("¿Quitar esta foto?")) void send({ method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code, lineId, id: p.id }) }, "Foto quitada"); }}
          >
            <X size={13} aria-hidden="true" />
          </button>
        </span>
      ))}
      {photos.length < MAX && (
        <button type="button" className="dphotos__add" disabled={busy} onClick={() => input.current?.click()} title="También puedes pegar una captura con Ctrl+V">
          {busy ? <Loader2 size={18} className="spin" aria-hidden="true" /> : <ImagePlus size={18} aria-hidden="true" />}
          {busy ? "Subiendo…" : "Agregar fotos"}
        </button>
      )}
      </div>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; void upload(f); }} />
    </div>
  );
}
