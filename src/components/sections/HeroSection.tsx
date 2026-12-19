import Link from "next/link";
import { getImageProps } from "next/image";
import { ArrowRight, Clock, KeyRound, Globe2 } from "lucide-react";
import { HeroScene } from "./HeroScene";
import { HeroPrice } from "./HeroPrice";
import { CounterRoll } from "@/components/motion/CounterRoll";
import { MagneticButton } from "@/components/motion/Interactive";
import { MotionToggle } from "@/components/motion/MotionToggle";

// Monedas sueltas (capa propia, se funden con el fondo por mix-blend: screen).
// x/y en % del hero; depth = cuánto responden al cursor y al scroll.
const COINS = [
  { x: 56, y: 18, s: 92, depth: 1.0, d: 7.5, r: -14, mobile: true },
  { x: 90, y: 12, s: 70, depth: 0.7, d: 9.5, r: 18, mobile: true },
  { x: 47, y: 62, s: 58, depth: 1.3, d: 6.2, r: 8, mobile: false },
  { x: 93, y: 58, s: 118, depth: 1.6, d: 11, r: -6, mobile: true },
  { x: 70, y: 82, s: 64, depth: 0.85, d: 8.4, r: 22, mobile: false },
];

export function HeroSection({ deliveredClaim, supportHours, fromPrices, minRobux, currencies, demo = true }: { deliveredClaim: string | null; supportHours: string; fromPrices: Record<string, string>; minRobux: number; currencies: string[]; demo?: boolean }) {
  const common = { alt: "", sizes: "100vw", priority: true, quality: 85 };
  const { props: { srcSet: desktop } } = getImageProps({ ...common, src: "/img/hero-desktop.webp", width: 1536, height: 864 });
  const { props: { srcSet: mobile, ...rest } } = getImageProps({ ...common, src: "/img/hero-mobile.webp", width: 1024, height: 1536 });

  return (
    <section className="hero" id="inicio" aria-labelledby="hero-title" data-enter data-ambient-scope data-hero>
      {/* Capa 1: luz ambiental del fondo */}
      <div className="hero__bg" data-layer="bg" aria-hidden="true">
        <div className="hero__bg-mouse">
          <span className="hero__light hero__light--a" />
          <span className="hero__light hero__light--b" />
        </div>
      </div>

      {/* Capa 2: escena (personaje). scroll > cursor > respiración, cada envoltura con su propia transformación */}
      <div className="hero__scene" data-layer="scene" aria-hidden="true">
        <div className="hero__scene-mouse" data-depth="scene">
          <div className="hero__scene-breathe">
            <picture>
              <source media="(min-width: 768px)" srcSet={desktop} />
              <source media="(max-width: 767px)" srcSet={mobile} />
              {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text */}
              <img {...rest} className="hero__img" />
            </picture>
          </div>
        </div>
        <span className="hero__sheen" />
      </div>

      {/* Capa 3: partículas (canvas) */}
      <div className="hero__particles" data-layer="particles" aria-hidden="true">
        <canvas />
      </div>

      {/* Capa 4: monedas flotantes */}
      <div className="hero__coins" aria-hidden="true">
        {COINS.map((c, i) => (
          <div
            key={i}
            className={`hero-coin${c.mobile ? "" : " hero-coin--desk"}`}
            data-coin={i}
            data-depth={c.depth}
            style={{ left: `${c.x}%`, top: `${c.y}%`, width: c.s, height: c.s }}
          >
            <div className="hero-coin__mouse">
              <div
                className="hero-coin__float"
                style={{ ["--fd" as string]: `${c.d}s`, ["--fdl" as string]: `${-i * 1.7}s`, ["--fr" as string]: `${c.r}deg` }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/img/pack-coin.webp" alt="" width={c.s} height={c.s} decoding="async" />
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="wrap">
        <div className="hero__copy" data-hero-copy>
          <span className="pill" data-hero-fade>
            {demo && <span className="tag tag--demo">Demo</span>} Robux por Grupo o Gamepass · Colombia y Latinoamérica
          </span>
          <h1 id="hero-title">
            <span className="line"><span className="line__in">Más Robux.</span></span>
            <span className="line"><span className="line__in chrome-text chrome-text--live">Más posibilidades.</span></span>
          </h1>
          <p className="hero__lead" data-hero-fade>Elige tus Robux, paga en tu moneda y sigue tu pedido sin complicaciones.</p>
          <HeroPrice prices={fromPrices} minRobux={minRobux} />
          <div className="btn-row" data-hero-fade>
            <MagneticButton>
              <Link href="#paquetes" className="btn btn--primary btn--sheen" data-track="hero_cta">
                Explorar paquetes <ArrowRight size={18} className="arrow" aria-hidden="true" />
              </Link>
            </MagneticButton>
            <MagneticButton>
              <Link href="#como-funciona" className="btn btn--secondary">Cómo funciona</Link>
            </MagneticButton>
          </div>
          <MotionToggle variant="hint" />
        </div>
        <ul className="hero__facts" aria-label="Datos de la tienda" data-hero-facts>
          {deliveredClaim && (
            <li data-hero-fact>
              <strong><CounterRoll value={deliveredClaim} />+</strong>
              <span>Robux entregados</span>
            </li>
          )}
          <li data-hero-fact>
            <strong><Clock size={18} aria-hidden="true" /> {/24 horas/i.test(supportHours) ? "Soporte 24/7" : "Todos los días"}</strong>
            <span>{/24 horas/i.test(supportHours) ? "Personas reales, todos los días" : supportHours.replace("Todos los días de ", "Atención de ")}</span>
          </li>
          <li data-hero-fact>
            <strong><Globe2 size={18} aria-hidden="true" /> {currencies.length} monedas</strong>
            <span>{currencies.slice(0, -1).join(", ")} y {currencies.at(-1)}</span>
          </li>
          <li data-hero-fact>
            <strong><KeyRound size={18} aria-hidden="true" /> Sin contraseña</strong>
            <span>Solo tu usuario de Roblox</span>
          </li>
        </ul>
      </div>
      <a href="#metodos" className="hero__scroll" aria-label="Bajar a los métodos de entrega" data-hero-fade />
      <HeroScene />
    </section>
  );
}
