"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { MessageCircle, Plus } from "lucide-react";
import type { FaqItem } from "@/server/store";
import { track } from "@/lib/analytics";
import { RevealText, StaggerContainer } from "@/components/motion/Reveal";

/** ¿Está abierto ahora? Calculado con la hora de Colombia (UTC-5, sin horario de verano). */
function supportOpenNow(): boolean {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Bogota", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date());
  const h = Number(parts.find((p) => p.type === "hour")?.value);
  const m = Number(parts.find((p) => p.type === "minute")?.value);
  const mins = h * 60 + m;
  return mins >= 15 * 60 + 30 && mins < 22 * 60 + 30;
}

export function FaqSection({ faqs, supportHours }: { faqs: FaqItem[]; supportHours: string }) {
  const [open, setOpen] = useState<boolean | null>(null);
  useEffect(() => {
    const always = /24 horas/i.test(supportHours);
    setOpen(always || supportOpenNow());
    if (always) return;
    const t = setInterval(() => setOpen(supportOpenNow()), 60_000);
    return () => clearInterval(t);
  }, [supportHours]);

  return (
    <section id="preguntas" aria-labelledby="faq-title">
      <div className="wrap faq__grid">
        <div>
          <div className="section-head" style={{ marginBottom: 0 }}>
            <RevealText id="faq-title">Preguntas frecuentes</RevealText>
            <p>Respuestas cortas sobre plazos, pagos y seguridad.</p>
          </div>
          <StaggerContainer variant="rise"><div className="card support">
            <span className="support__icon"><MessageCircle size={26} aria-hidden="true" /></span>
            <h3>¿Necesitas ayuda? Estamos aquí</h3>
            <p>Escríbenos con tu código de pedido y te responde una persona del equipo.</p>
            <p className="hours">
              <span className={`dot${open ? " dot--on" : ""}`} aria-hidden="true" />
              {open === null ? supportHours : open ? "Atendiendo ahora" : "Fuera de horario"} · {/24 horas/i.test(supportHours) ? supportHours : `${supportHours}, hora de Colombia`}
            </p>
            <div>
              <Link href="/cuenta/pedidos" className="btn btn--secondary">Ver mis pedidos</Link>
            </div>
          </div></StaggerContainer>
        </div>
        <StaggerContainer className="accordion" variant="rise" stagger={0.06}>
          {faqs.map((f) => (
            <details key={f.id} name="faq" onToggle={(e) => (e.currentTarget as HTMLDetailsElement).open && track("faq_opened", { id: f.id })}>
              <summary>
                {f.q}
                <Plus size={20} className="chev" aria-hidden="true" />
              </summary>
              <p className="answer">{f.a}</p>
            </details>
          ))}
        </StaggerContainer>
      </div>
    </section>
  );
}
