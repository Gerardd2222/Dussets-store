"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import { ArrowRight, Check, Info, Loader2 } from "lucide-react";
import { findPrice, useStore } from "@/features/store/StoreProvider";
import { Flag } from "@/components/ui/Flag";
import { formatMoney, formatRobux } from "@/server/domain/money";
import type { DeliveryMethodId } from "@/server/domain/catalogSeed";
import { track } from "@/lib/analytics";
import { FloatingAsset, RevealText, StaggerContainer, ParallaxLayer } from "@/components/motion/Reveal";
import { AnimatedCounter, MagneticButton, useSpotlight } from "@/components/motion/Interactive";
import { TILT } from "@/lib/motion/tokens";

function artFor(amount: number) {
  if (amount <= 400) return "/img/pack-coin.webp";
  if (amount <= 1000) return "/img/pack-small.webp";
  return "/img/pack-stack.webp";
}

export function DeliveryMethodSelector() {
  const { catalog, method, setMethod } = useStore();
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [thumb, setThumb] = useState({ x: 0, w: 0 });

  useLayoutEffect(() => {
    const el = refs.current[method];
    if (el) setThumb({ x: el.offsetLeft - 4, w: el.offsetWidth });
  }, [method]);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const ids = catalog.deliveryMethods.map((m) => m.id);
    const i = ids.indexOf(method);
    const next = ids[(i + (e.key === "ArrowRight" ? 1 : ids.length - 1)) % ids.length] as DeliveryMethodId;
    setMethod(next);
    refs.current[next]?.focus();
  };

  return (
    <div className="segmented" role="radiogroup" aria-label="Método de entrega" onKeyDown={onKey}>
      <span className="segmented__thumb" aria-hidden="true" style={{ transform: `translateX(${thumb.x}px)`, width: thumb.w }} />
      {catalog.deliveryMethods.map((m) => (
        <button
          key={m.id}
          ref={(el) => {
            refs.current[m.id] = el;
          }}
          type="button"
          role="radio"
          aria-checked={method === m.id}
          tabIndex={method === m.id ? 0 : -1}
          onClick={() => setMethod(m.id)}
        >
          {m.short}
          <small>{m.id === "group" ? "más barato, con 14 días" : "más directo"}</small>
        </button>
      ))}
    </div>
  );
}

export function CountrySelector() {
  const { catalog, country, setCountry } = useStore();
  return (
    <div className="countries" role="group" aria-label="País y moneda">
      {catalog.countries.map((c) => (
        <button key={c.code} type="button" aria-pressed={c.code === country} onClick={() => setCountry(c.code)}>
          <Flag code={c.code} /> {c.name}
        </button>
      ))}
    </div>
  );
}

function RobuxPackageCard({ amount, wide }: { amount: number; wide?: boolean }) {
  const { catalog, method, currency, amount: selected, setAmount } = useStore();
  const p = findPrice(catalog, amount, method, currency);
  const available = !!p && p.available && p.priceMinor !== null;
  const isSel = selected === amount && available;
  const methodName = catalog.deliveryMethods.find((m) => m.id === method)?.short ?? "";
  const spot = useSpotlight<HTMLButtonElement>(TILT.pack);

  return (
    <button
      ref={spot}
      type="button"
      role="radio"
      aria-checked={isSel}
      aria-disabled={!available}
      className={`card pack fx-tilt fx-spot${wide ? " pack--wide" : ""}`}
      onClick={() => available && setAmount(isSel ? null : amount)}
      aria-label={
        available
          ? `${formatRobux(amount)} Robux por ${methodName}, ${formatMoney(p!.priceMinor!, currency)}`
          : `${formatRobux(amount)} Robux: sin precio publicado en este país`
      }
    >
      <div className="pack__art">
        <FloatingAsset duration={5 + (amount % 7) * 0.9} delay={(amount % 5) * 0.8} y={wide ? 12 : 8} rotate={amount % 2 ? 3 : -3}>
          <span className="fx-shift" style={{ display: "block" }}>
            <Image src={artFor(amount)} alt="" width={wide ? 320 : 220} height={wide ? 320 : 220} sizes={wide ? "320px" : "220px"} />
          </span>
        </FloatingAsset>
      </div>
      <div className="pack__body">
        <span className="pack__amount">
          {formatRobux(amount)} <small>Robux</small>
        </span>
        {available ? (
          <span className="pack__price">
            <span key={currency} className="price-swap"><AnimatedCounter value={p!.priceMinor!} unitKey={currency} format={(n) => formatMoney(n, currency)} /></span>
            <small>{currency}</small>
          </span>
        ) : (
          <span className="pack__price muted">Sin precio publicado</span>
        )}
        <span className="pack__foot">
          <span>{available ? `Por ${methodName} · disponible` : "No disponible en este país"}</span>
          <span className="pack__check" aria-hidden="true">
            <Check size={14} color="#000" strokeWidth={3} />
          </span>
        </span>
      </div>
    </button>
  );
}

export function PackageGrid() {
  const { catalog } = useStore();
  const amounts = catalog.amounts;
  const last = amounts[amounts.length - 1];
  return (
    <StaggerContainer className="packs" role="radiogroup" aria-label="Paquetes de Robux" variant="scale" stagger={0.07}>
      {amounts.map((a) => (
        <RobuxPackageCard key={a} amount={a} wide={a === last && amounts.length % 4 !== 0} />
      ))}
    </StaggerContainer>
  );
}

export function Catalog() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const { catalog, country, currency, method, amount, setCurrency } = useStore();
  const countryObj = catalog.countries.find((c) => c.code === country)!;
  const anyPrice = catalog.packages.some((p) => p.currency === currency && p.available);
  const price = amount ? findPrice(catalog, amount, method, currency) : null;
  const methodObj = catalog.deliveryMethods.find((m) => m.id === method)!;
  const [focus, setFocus] = useState(false);

  // Al elegir un método desde sus tarjetas, el catálogo resalta el cambio.
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const on = () => {
      setFocus(false);
      requestAnimationFrame(() => setFocus(true));
      clearTimeout(t);
      t = setTimeout(() => setFocus(false), 1200);
    };
    window.addEventListener("catalog:focus", on);
    return () => {
      window.removeEventListener("catalog:focus", on);
      clearTimeout(t);
    };
  }, []);

  return (
    <section className={`catalog${focus ? " catalog-focus" : ""}`} id="paquetes" aria-labelledby="paquetes-title" data-ambient-scope>
      <ParallaxLayer speed={0.3} className="section-glow" />
      <div className="wrap">
        <div className="section-head">
          <RevealText id="paquetes-title">Encuentra tus Robux</RevealText>
          <p>Elige la cantidad y el método que prefieras. El precio que ves es el que pagas.</p>
        </div>

        <div className="catalog__bar">
          <DeliveryMethodSelector />
          <CountrySelector />
        </div>

        {countryObj.currencies.length > 1 && (
          <div className="countries" role="group" aria-label="Moneda" style={{ marginBottom: 24 }}>
            {countryObj.currencies.map((c) => (
              <button key={c} type="button" aria-pressed={c === currency} onClick={() => setCurrency(c)}>
                {c}
              </button>
            ))}
          </div>
        )}

        {!anyPrice && (
          <p className="notice" role="status" style={{ marginBottom: 24 }}>
            <Info size={18} aria-hidden="true" />
            <span>
              Todavía no publicamos precios en {currency} para {countryObj.name}. Puedes ver los paquetes y
              volver pronto, o elegir Colombia para ver los precios en pesos.
            </span>
          </p>
        )}

        <PackageGrid />

        <div className="summary" data-rv-item>
          <p className="visually-hidden" aria-live="polite">
            {amount && price?.priceMinor != null
              ? `${formatRobux(amount)} Robux por ${methodObj.short}: ${formatMoney(price.priceMinor, currency)}`
              : ""}
          </p>
          <dl>
            <div>
              <dt>Paquete</dt>
              <dd>{amount ? `${formatRobux(amount)} Robux` : "Elige un paquete"}</dd>
            </div>
            <div>
              <dt>Método</dt>
              <dd>{methodObj.name}</dd>
            </div>
            <div>
              <dt>Plazo</dt>
              <dd>{methodObj.timing.replace("Entrega estimada: ", "")}</dd>
            </div>
            <div className="summary__total">
              <dt>Total</dt>
              <dd>{price?.priceMinor != null ? <AnimatedCounter value={price.priceMinor} unitKey={currency} format={(n) => formatMoney(n, currency)} /> : "—"}</dd>
            </div>
          </dl>
          <MagneticButton>
          <button
            type="button"
            className="btn btn--primary"
            disabled={!price || price.priceMinor == null || pending}
            onClick={() =>
              start(() => {
                track("checkout_started", { amount: amount!, method });
                router.push(`/robux?net=${amount}&method=${method}`);
              })
            }
          >
            {pending ? <Loader2 size={18} className="spin" aria-hidden="true" /> : null}
            {pending ? "Abriendo el pago" : "Continuar al pago"}
            {!pending && <ArrowRight size={18} className="arrow" aria-hidden="true" />}
          </button>
          </MagneticButton>
        </div>
      </div>
    </section>
  );
}
