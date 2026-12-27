"use client";

import { ROBLOX_GROUPS } from "@/server/domain/groups";
import { useRef, useState } from "react";
import { motion } from "motion/react";
import { gsap, useGSAP, motionFull } from "@/lib/motion/gsap";
import { BEZIER, DUR, EASE } from "@/lib/motion/tokens";
import { RevealText, ParallaxLayer } from "@/components/motion/Reveal";
import { ROBLOX_MARKETPLACE_FEE_PERCENT, gamepassListPrice } from "@/server/domain/catalogSeed";
import { formatRobux } from "@/server/domain/money";

const STEPS = [
  { t: "Elige tu cantidad", d: "Selecciona un paquete y un método de entrega." },
  { t: "Completa tu pedido", d: "Revisa la información y el importe, y elige cómo pagar." },
  { t: "Consulta el estado", d: "Sigue el progreso desde tu panel de pedidos con tu código." },
];

export function HowItWorks() {
  const ref = useRef<HTMLOListElement>(null);
  const [tab, setTab] = useState<"group" | "gamepass">("gamepass");

  // La línea que une los pasos se dibuja con el scroll (scrub); los números aparecen en secuencia.
  useGSAP(
    () => {
      const el = ref.current;
      if (!el || !motionFull()) return;
      gsap.fromTo(
        el,
        { "--line-progress": 0 },
        { "--line-progress": 1, ease: "none", scrollTrigger: { trigger: el, start: "top 80%", end: "bottom 45%", scrub: 0.5 } },
      );
      const nums = el.querySelectorAll(".step__num");
      const texts = el.querySelectorAll(".step > div");
      const tl = gsap.timeline({ scrollTrigger: { trigger: el, start: "top 78%", once: true } });
      tl.fromTo(nums, { scale: 0.4, opacity: 0, rotate: -12, x: 0, y: 0 }, { scale: 1, opacity: 1, rotate: 0, x: 0, y: 0, duration: 0.7, ease: EASE.enter, stagger: 0.22 }, 0).fromTo(
        texts,
        { opacity: 0, y: 24, x: 0 },
        { opacity: 1, y: 0, x: 0, duration: 0.7, ease: EASE.out, stagger: 0.22 },
        0.12,
      );
    },
    { scope: ref },
  );

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      const next = tab === "group" ? "gamepass" : "group";
      setTab(next);
      document.getElementById(`tab-${next}`)?.focus();
    }
  };

  return (
    <section className="how" id="como-funciona" aria-labelledby="como-title">
      <ParallaxLayer speed={0.22} className="section-glow" style={{ ["--gx" as string]: "15%" }} />
      <div className="wrap">
        <div className="section-head">
          <RevealText id="como-title">De elegir tus Robux a recibirlos</RevealText>
          <p>Tres pasos, y cada uno queda registrado en tu pedido.</p>
        </div>
        <ol className="steps" ref={ref}>
          {STEPS.map((s, i) => (
            <li className="step" key={s.t}>
              <span className="step__num" aria-hidden="true">{i + 1}</span>
              <div>
                <h3>{s.t}</h3>
                <p>{s.d}</p>
              </div>
            </li>
          ))}
        </ol>

        <div className="how__detail">
          <div className="section-head" style={{ marginBottom: 0 }}>
            <h3 style={{ fontSize: "var(--t-h3)" }}>Cada método, paso a paso</h3>
            <p>Lo que haces tú y lo que hacemos nosotros, con los plazos de Roblox.</p>
          </div>
          <div className="tabs">
            <div className="tablist" role="tablist" aria-label="Método" onKeyDown={onKey}>
              <button id="tab-group" role="tab" aria-selected={tab === "group"} aria-controls="panel-group" tabIndex={tab === "group" ? 0 : -1} onClick={() => setTab("group")}>
                {tab === "group" && <motion.span layoutId="how-tab-pill" className="tab-pill" transition={{ duration: DUR.component, ease: BEZIER.out }} />}
                <span>Por Grupo</span>
              </button>
              <button id="tab-gamepass" role="tab" aria-selected={tab === "gamepass"} aria-controls="panel-gamepass" tabIndex={tab === "gamepass" ? 0 : -1} onClick={() => setTab("gamepass")}>
                {tab === "gamepass" && <motion.span layoutId="how-tab-pill" className="tab-pill" transition={{ duration: DUR.component, ease: BEZIER.out }} />}
                <span>Por Gamepass</span>
              </button>
            </div>
            <div className="card tabpanel" id="panel-group" role="tabpanel" aria-labelledby="tab-group" hidden={tab !== "group"}>
              <ol>
                <li>Únete al <a className="link" href={ROBLOX_GROUPS[0]!.url} target="_blank" rel="noopener noreferrer">grupo de Dussets en Roblox</a> con tu cuenta.</li>
                <li>Espera 14 días sin salirte: antes, Roblox no deja enviarte Robux y la tienda no te deja comprar por Grupo.</li>
                <li>Elige el paquete, escribe tu usuario de Roblox y paga.</li>
                <li>Enviamos los Robux desde el grupo y el pedido pasa a Completado.</li>
              </ol>
              <p className="note">Si sales del grupo antes de la entrega, Roblox no permite enviarte los Robux.</p>
            </div>
            <div className="card tabpanel" id="panel-gamepass" role="tabpanel" aria-labelledby="tab-gamepass" hidden={tab !== "gamepass"}>
              <ol>
                <li>Crea un Gamepass en una experiencia tuya de Roblox.</li>
                <li>
                  Ponle el precio que te indicamos. Roblox se queda con el {ROBLOX_MARKETPLACE_FEE_PERCENT} %: para recibir
                  {" "}{formatRobux(1000)} Robux, el Gamepass vale {formatRobux(gamepassListPrice(1000))}.
                </li>
                <li>Compramos el Gamepass. Roblox muestra los Robux como pendientes durante 5 días.</li>
                <li>Pasados los 5 días, los Robux aparecen en tu saldo.</li>
              </ol>
              <p className="note">La comisión la cobra Roblox, por eso el Gamepass cuesta un poco más que el Grupo.</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
