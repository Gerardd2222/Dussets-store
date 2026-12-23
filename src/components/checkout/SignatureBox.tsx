"use client";

import { useRef, useState } from "react";
import { Eraser, PenLine } from "lucide-react";
import { isDrawnSignature, isFullName, MAX_SIGNATURE_POINTS, SIGNATURE_BOX, SIGNATURE_STATEMENTS, strokePath, type Stroke } from "@/server/domain/paymentRisk";

export interface SignatureValue { name: string; strokes: Stroke[]; accept: boolean }
export const EMPTY_SIGNATURE: SignatureValue = { name: "", strokes: [], accept: false };
export const signatureReady = (v: SignatureValue) => v.accept && isFullName(v.name) && isDrawnSignature(v.strokes);

/** Comprobante que se firma antes de pagar con un medio que permite contracargos. */
export function SignatureBox({ value, onChange }: { value: SignatureValue; onChange: (v: SignatureValue) => void }) {
  const drawing = useRef(false);
  const [live, setLive] = useState<Stroke | null>(null);
  const points = value.strokes.reduce((n, s) => n + s.length, 0) + (live?.length ?? 0);

  const at = (e: React.PointerEvent<SVGSVGElement>): [number, number] => {
    const r = e.currentTarget.getBoundingClientRect();
    const clamp = (v: number, max: number) => Math.round(Math.min(max, Math.max(0, v)));
    return [clamp(((e.clientX - r.left) / r.width) * SIGNATURE_BOX.width, SIGNATURE_BOX.width), clamp(((e.clientY - r.top) / r.height) * SIGNATURE_BOX.height, SIGNATURE_BOX.height)];
  };
  const end = () => {
    if (!drawing.current) return;
    drawing.current = false;
    if (live) onChange({ ...value, strokes: [...value.strokes, live].slice(-80) });
    setLive(null);
  };

  return (
    <section className="card co__sec sig" aria-labelledby="sig-t">
      <h2 id="sig-t"><PenLine size={18} aria-hidden="true" /> Firma tu comprobante</h2>
      <p className="muted co__hint">Con este medio de pago te pedimos confirmar la compra con tu firma. Nos protege a ti y a nosotros de cobros que nadie reconoce.</p>
      <ul className="sig__list">{SIGNATURE_STATEMENTS.map((t) => <li key={t}>{t}</li>)}</ul>
      <label className="field">
        <span>Nombre y apellido del titular o de quien compra</span>
        <input value={value.name} onChange={(e) => onChange({ ...value, name: e.target.value })} maxLength={80} autoComplete="name" />
      </label>
      <div className="sig__pad">
        <svg
          viewBox={`0 0 ${SIGNATURE_BOX.width} ${SIGNATURE_BOX.height}`}
          role="img"
          aria-label="Recuadro para firmar con el dedo o el mouse"
          onPointerDown={(e) => { if (e.button !== 0 || points >= MAX_SIGNATURE_POINTS) return; e.currentTarget.setPointerCapture(e.pointerId); drawing.current = true; setLive([at(e)]); }}
          onPointerMove={(e) => {
            if (!drawing.current || points >= MAX_SIGNATURE_POINTS) return;
            const p = at(e);
            setLive((s) => (s && Math.hypot(s.at(-1)![0] - p[0], s.at(-1)![1] - p[1]) < 2 ? s : [...(s ?? []), p]));
          }}
          onPointerUp={end}
          onPointerCancel={end}
        >
          <line x1="40" y1="160" x2="560" y2="160" className="sig__line" />
          {[...value.strokes, ...(live ? [live] : [])].map((s, i) => <path key={i} d={strokePath(s)} />)}
        </svg>
        {!points && <span className="sig__ph" aria-hidden="true">Firma aquí con el dedo o el mouse</span>}
        <button type="button" className="btn btn--secondary btn--sm sig__clear" disabled={!points} onClick={() => onChange({ ...value, strokes: [] })}><Eraser size={14} aria-hidden="true" /> Borrar</button>
      </div>
      <label className="check-row">
        <input type="checkbox" checked={value.accept} onChange={(e) => onChange({ ...value, accept: e.target.checked })} />
        <span>Leí y acepto lo anterior, y esta es mi firma. Guardamos la fecha y la dirección IP junto con ella.</span>
      </label>
    </section>
  );
}
