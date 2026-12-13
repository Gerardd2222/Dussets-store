// Analítica respetuosa con la privacidad: eventos sin datos personales, guardados en una cola
// local (window.__dsEvents). Conectar aquí un proveedor sin cookies (por ejemplo Plausible
// o Umami autoalojado) cuando Dussets lo elija. Nunca se envían usuario, correo ni importes por persona.

export type AnalyticsEvent =
  | "landing_viewed"
  | "hero_cta_clicked"
  | "country_changed"
  | "delivery_method_selected"
  | "package_selected"
  | "checkout_started"
  | "checkout_completed_demo"
  | "faq_opened"
  | "reviews_viewed"
  | "order_status_viewed"
  | "repeat_visit"
  | "add_to_cart";

type Props = Record<string, string | number | boolean>;

declare global {
  interface Window {
    __dsEvents?: Array<{ e: AnalyticsEvent; p?: Props; t: number }>;
  }
}

export function track(e: AnalyticsEvent, p?: Props): void {
  if (typeof window === "undefined") return;
  (window.__dsEvents ??= []).push({ e, p, t: Date.now() });
  if (process.env.NODE_ENV === "development") console.debug("[analytics]", e, p ?? "");
}
