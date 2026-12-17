"use client";

import { useEffect, useRef } from "react";
import { useStore } from "@/features/store/StoreProvider";

// Anti-robots en formularios públicos: un campo trampa invisible (las personas no lo ven ni lo llenan) y,
// si la tienda configuró Cloudflare Turnstile, su verificación (casi siempre sin hacer nada).

declare global {
  interface Window {
    turnstile?: { render: (el: HTMLElement, opts: Record<string, unknown>) => string; reset: (id?: string) => void; remove: (id: string) => void };
  }
}

export type HumanFields = { website: string; turnstileToken: string };

export function HumanCheck({ value, onChange }: { value: HumanFields; onChange: (v: HumanFields) => void }) {
  const { catalog } = useStore();
  const siteKey = catalog.settings.turnstileSiteKey;
  const box = useRef<HTMLDivElement>(null);
  const latest = useRef(value);
  latest.current = value;

  useEffect(() => {
    if (!siteKey || !box.current) return;
    let id: string | null = null;
    let cancelled = false;
    const draw = () => {
      if (cancelled || !box.current || !window.turnstile) return;
      id = window.turnstile.render(box.current, {
        sitekey: siteKey,
        theme: "dark",
        language: "es",
        callback: (t: string) => onChange({ ...latest.current, turnstileToken: t }),
        "expired-callback": () => onChange({ ...latest.current, turnstileToken: "" }),
      });
    };
    if (window.turnstile) draw();
    else {
      let s = document.querySelector<HTMLScriptElement>("script[data-turnstile]");
      if (!s) {
        s = document.createElement("script");
        s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
        s.async = true;
        s.dataset.turnstile = "1";
        document.head.appendChild(s);
      }
      s.addEventListener("load", draw);
    }
    return () => {
      cancelled = true;
      if (id && window.turnstile) window.turnstile.remove(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [siteKey]);

  return (
    <>
      {/* Campo trampa: oculto para personas y lectores de pantalla. */}
      <div className="hp" aria-hidden="true">
        <label>
          Sitio web
          <input type="text" name="website" tabIndex={-1} autoComplete="off" value={value.website} onChange={(e) => onChange({ ...value, website: e.target.value })} />
        </label>
      </div>
      {siteKey && <div ref={box} className="turnstile" />}
    </>
  );
}
