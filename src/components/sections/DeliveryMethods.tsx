"use client";

import Image from "next/image";
import { ArrowRight, CalendarClock, Users, Ticket } from "lucide-react";
import { useStore } from "@/features/store/StoreProvider";
import type { DeliveryMethod, DeliveryMethodId } from "@/server/domain/catalogSeed";
import { formatMoney } from "@/server/domain/money";
import { ParallaxLayer, RevealText, StaggerContainer } from "@/components/motion/Reveal";
import { useSpotlight } from "@/components/motion/Interactive";
import { TILT } from "@/lib/motion/tokens";
import { goToCatalog } from "@/components/commerce/catalogFocus";
import { GroupLinks } from "@/components/robux/GroupGate";

const COPY: Record<DeliveryMethodId, { img: string; badge: string; lead: string; steps: string[]; icon: typeof Users }> = {
  group: {
    img: "/img/method-group.webp",
    badge: "Precio más bajo",
    lead: "Más barato, solo si ya llevas 14 días en nuestro grupo de Roblox. Los Robux te llegan desde el grupo.",
    steps: ["Únete hoy al grupo de Dussets en Roblox.", "Espera 14 días sin salirte.", "Compra y recibe los Robux desde el grupo."],
    icon: Users,
  },
  gamepass: {
    img: "/img/method-gamepass.webp",
    badge: "Sin unirte a un grupo",
    lead: "Un pase es un artículo de tu juego. Nosotros lo compramos y así Roblox te da los Robux. Roblox cobra su 30 % y los deja pendientes unos días.",
    steps: ["Crea un Gamepass en tu experiencia.", "Ponle el precio que te damos.", "Lo compramos y Roblox lo acredita."],
    icon: Ticket,
  },
};

function MethodCard({ m, from }: { m: DeliveryMethod; from: number | null }) {
  const { setMethod } = useStore();
  const ref = useSpotlight<HTMLElement>(TILT.method);
  const c = COPY[m.id];
  return (
    <article ref={ref} className="card method-card fx-tilt fx-spot" data-rv-clip>
      <div className="method-card__art">
        <ParallaxLayer speed={0.08} className="method-card__parallax">
          <div className="fx-shift method-card__shift">
            <Image src={c.img} alt="" fill sizes="(max-width: 899px) 100vw, 640px" style={{ objectFit: "cover" }} />
          </div>
        </ParallaxLayer>
      </div>
      <div className="method-card__body">
        <div className="method-card__title">
          <h3>{m.name}</h3>
          <span className="tag">{c.badge}</span>
        </div>
        <p style={{ color: "#d4d4d8" }}>{c.lead}</p>
        <ol>
          {c.steps.map((s) => <li key={s}>{s}</li>)}
        </ol>
        {m.id === "group" && <GroupLinks />}
        <div className="method-card__meta">
          <div style={{ display: "grid", gap: 6 }}>
            <p><CalendarClock size={16} aria-hidden="true" /> <strong>{m.timing}</strong></p>
            {from !== null && <p>200 Robux por {formatMoney(from, "COP")}</p>}
          </div>
          <a
            href="#paquetes"
            className="btn btn--secondary"
            onClick={(e) => {
              e.preventDefault();
              setMethod(m.id);
              goToCatalog();
            }}
            aria-label={`Ver paquetes de ${m.name}`}
          >
            Ver paquetes <ArrowRight size={18} className="arrow" aria-hidden="true" />
          </a>
        </div>
      </div>
    </article>
  );
}

export function DeliveryMethods() {
  const { catalog } = useStore();
  const fromCop = (m: DeliveryMethodId) =>
    catalog.packages.find((p) => p.method === m && p.currency === "COP" && p.amount === 200)?.priceMinor ?? null;

  return (
    <section className="methods" id="metodos" aria-labelledby="metodos-title" data-ambient-scope>
      <ParallaxLayer speed={0.25} className="section-glow" style={{ ["--gx" as string]: "20%" }} />
      <div className="wrap">
        <div className="section-head">
          <RevealText id="metodos-title">Elige cómo recibir tus Robux</RevealText>
          <p>Dos caminos con precios y plazos distintos. Los dos se explican antes de pagar.</p>
        </div>
        <StaggerContainer className="methods__grid" variant="clip" stagger={0.18}>
          {catalog.deliveryMethods.map((m) => (
            <MethodCard key={m.id} m={m} from={fromCop(m.id)} />
          ))}
        </StaggerContainer>
      </div>
    </section>
  );
}
