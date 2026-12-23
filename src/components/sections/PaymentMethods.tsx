"use client";

import { AnimatePresence, motion } from "motion/react";
import { KeyRound, ListChecks, MessagesSquare } from "lucide-react";
import { useStore } from "@/features/store/StoreProvider";
import type { PaymentMethodId } from "@/server/domain/catalogSeed";
import { RevealText, StaggerContainer } from "@/components/motion/Reveal";
import { BEZIER, DUR } from "@/lib/motion/tokens";

// Logos reales con licencia (scripts/icons.mjs de tasteskill). Nequi y Bancolombia no tienen
// un archivo con licencia libre: Dussets debe aportar los oficiales de sus kits de prensa.
const LOGO: Partial<Record<PaymentMethodId, string>> = {
  paypal: "/icons/paypal.svg",
  binance: "/icons/binance.svg",
};

const DETAIL: Record<PaymentMethodId, string> = {
  wompi: "Nequi, PSE, botón Bancolombia o tarjeta, en COP",
  mercadopago: "PSE, tarjeta o Efecty, en COP",
  dlocalgo: "PSE, SPEI, Pix o tu banco, en tu moneda",
  dlocalgo_cash: "Pagas en un punto cercano, en tu moneda",
  dlocalgo_card: "Crédito o débito, con verificación de tu banco",
  transferencia: "Nequi o Bancolombia, sin comisión; lo confirmamos a mano",
  nequi: "Transferencia desde la app, en COP",
  bancolombia: "Transferencia o QR, en COP",
  binance: "USDT por Binance Pay, sin comisión; lo confirmamos a mano",
  paypal: "Pago en USD",
};

export function PaymentMethods() {
  const { catalog, country } = useStore();
  const list = catalog.paymentMethods.filter((p) => p.countries.includes(country));
  const countryName = catalog.countries.find((c) => c.code === country)?.name;

  return (
    <section id="pagos" aria-labelledby="pagos-title">
      <div className="wrap">
        <div className="section-head">
          <RevealText id="pagos-title">Paga como siempre</RevealText>
          <p>
            Los medios que ya usas, según tu país. Hoy ves los de{" "}
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={countryName}
                style={{ display: "inline-block" }}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: DUR.micro, ease: BEZIER.out }}
              >
                {countryName}
              </motion.span>
            </AnimatePresence>
            .
          </p>
        </div>
        <div className="payments__grid">
          <StaggerContainer className="card" variant="left">
            <ul className="pay-list" aria-label={`Métodos de pago en ${countryName}`} style={{ listStyle: "none", margin: 0 }}>
              <AnimatePresence mode="popLayout" initial={false}>
                {list.map((p, i) => (
                  <motion.li
                    key={p.id}
                    layout
                    className="pay-item"
                    initial={{ opacity: 0, y: 14, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1, transition: { duration: DUR.component, ease: BEZIER.out, delay: i * 0.06 } }}
                    exit={{ opacity: 0, scale: 0.94, transition: { duration: DUR.micro } }}
                  >
                    {LOGO[p.id] ? (
                      <span className="pay-item__logo">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={LOGO[p.id]} alt="" width={26} height={26} />
                      </span>
                    ) : (
                      <span className="pay-item__logo pay-item__logo--text" aria-hidden="true">{p.name[0]}</span>
                    )}
                    <div>
                      <strong>{p.name}</strong>
                      <span>{DETAIL[p.id]}</span>
                    </div>
                    <span className="tag" style={{ marginLeft: "auto" }}>{p.live ? "Activo" : "Simulado"}</span>
                  </motion.li>
                ))}
              </AnimatePresence>
            </ul>
          </StaggerContainer>
          <div className="card trust">
            <StaggerContainer as="ul" variant="right" stagger={0.12}>
              <li>
                <span className="trust__icon"><ListChecks size={20} aria-hidden="true" /></span>
                <div>
                  <h3>El total antes de pagar</h3>
                  <p>Precio, moneda y plazo se muestran en el resumen. No hay cargos que aparezcan al final.</p>
                </div>
              </li>
              <li>
                <span className="trust__icon"><KeyRound size={20} aria-hidden="true" /></span>
                <div>
                  <h3>Nunca pedimos tu contraseña</h3>
                  <p>Solo tu usuario de Roblox. Ni contraseña, ni códigos, ni cookies de sesión.</p>
                </div>
              </li>
              <li>
                <span className="trust__icon"><MessagesSquare size={20} aria-hidden="true" /></span>
                <div>
                  <h3>Atención de personas</h3>
                  <p>{/24 horas/i.test(catalog.settings.supportHours) ? `${catalog.settings.supportHours}: escríbenos cuando quieras.` : `${catalog.settings.supportHours}, hora de Colombia.`}</p>
                </div>
              </li>
            </StaggerContainer>
          </div>
        </div>
      </div>
    </section>
  );
}
