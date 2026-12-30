import type { Stroke } from "./domain/paymentRisk.ts";
import type { SocialProvider } from "./domain/social.ts";
import type { Session } from "./sessions.ts";
import { ROBUX_PRICES } from "./domain/robuxPrices.ts";
import { DEFAULT_MEMBERSHIP, DEFAULT_PROMOS, DEFAULT_REFERRAL, type DiscountReason, type MembershipPlan, type MembershipRules, type MembershipState, type PromoCode, type ReferralRules } from "./domain/perks.ts";
import "server-only";
import { promises as fs, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import {
  COUNTRIES,
  DELIVERY_METHODS,
  PAYMENT_METHODS,
  seedPrices,
  type Country,
  type CountryCode,
  type DeliveryMethod,
  type PaymentMethod,
  type PaymentMethodId,
  type RegionalPrice,
} from "./domain/catalogSeed.ts";
import type { CurrencyCode } from "./domain/money.ts";
import type { AttemptStatus, FulfillmentStatus, PaymentStatus } from "./domain/lifecycle.ts";
import type { LedgerEntry, RewardRules } from "./domain/ledger.ts";
import type { ItemRates } from "./domain/itemPricing.ts";
import type { RobuxPricing, RobuxMethod } from "./domain/robux.ts";
import { DEFAULT_FINANCE, type FinanceSettings } from "./domain/finance.ts";
import type { CrmNote } from "./domain/crm.ts";
import type { ExternalSale } from "./externalSales.ts";

// Almacén de la demo: un archivo JSON con escritura atómica y una cola para no pisar escrituras.
// La interfaz (readDb / mutateDb) es la frontera que se cambia por PostgreSQL + Prisma en producción
// (ver prisma/schema.prisma). Cada mutateDb es una "transacción": o se guarda todo, o nada.

// ---------- Catálogo de juegos ----------

export type GameStatus = "draft" | "published";

export interface Game {
  slug: string;
  name: string;
  order: number;
  /** Prioridad editorial propuesta para el lanzamiento; no es un ranking de ventas ni de jugadores. */
  priority: string;
  status: GameStatus;
  icon: string | null;
  banner: string | null;
  source: string;
  reviewedAt: string;
  roblox: { universeId: number; robloxName: string; status: "candidate" | "confirmed"; method: string } | null;
}

export type GiftingStatus = "pending" | "verified" | "unavailable" | "retired";
export type DeliveryKind = "unset" | "gift_in_game" | "trade" | "manual_in_game";
export type ItemType =
  | "gamepass"
  | "consumable"
  | "game_currency"
  | "permanent_fruit"
  | "bundle"
  | "tradeable_item"
  | "other"
  | "unclassified";

export interface Product {
  key: string;
  gameSlug: string;
  slug: string;
  name: string;
  description: string | null;
  /** Categoría comercial (etiqueta de la tienda de referencia) y la categoría de Dussets que la agrupa. */
  commercialCategory: string;
  category: string;
  categoryLabel: string;
  /** Tipo técnico de Roblox (según la API oficial, si hubo coincidencia) y tipo de producto para la venta. */
  robloxKind: "gamepass" | "developer-product" | "unknown";
  itemType: ItemType;
  images: { card: string; detail: string; original: string; sha256: string } | null;
  roblox: {
    universeId?: number;
    kind?: "gamepass" | "developer-product";
    id?: number;
    priceInRobux?: number | null;
    isForSale?: boolean;
    matchedBy?: string;
    fetchedAt?: string;
    status: "candidate" | "confirmed" | "ambiguous";
  } | null;
  /** Costo en Robux de entregar el producto como regalo (puede superar el precio normal). */
  gift: { robux: number; source: string; fetchedAt: string | null } | null;
  repeatable: boolean;
  maxQuantity: number;
  reference: {
    source: string;
    imageSource: string | null;
    featured: boolean;
    giftInName: boolean;
    assetUse: string;
    provisionalClass: string;
  };
  reviewedAt: string;
  /** Fecha en que se agregó desde la API de Roblox (pases nuevos). */
  addedAt?: string;
  // ----- Campos que administra Dussets (la importación no los toca) -----
  published: boolean;
  availability: "available" | "unavailable";
  /** La sincronización lo marcó no disponible porque Roblox dejó de venderlo (vuelve solo si Roblox lo vende otra vez). */
  autoUnavailable?: boolean;
  featured: boolean;
  priceOverride: Partial<Record<CurrencyCode, number>>;
  delivery: {
    kind: DeliveryKind;
    requiresOnline: boolean;
    recipientRequirements: string | null;
    giftingStatus: GiftingStatus;
    evidence: Array<{ at: string; by: string; note: string }>;
    source: string | null;
    checkedAt: string | null;
  };
  related: string[];
}

// ---------- Cuentas ----------

export interface User {
  id: string;
  email: string;
  createdAt: string;
  role: "customer" | "support" | "admin";
  prefs: { currency: CurrencyCode; language: "es" };
  notificationsSeenAt: string | null;
  /** Nombre de usuario de la tienda (no es el de Roblox). Único, sin distinguir mayúsculas. */
  username?: string;
  /** Compra sin registro: cuenta temporal con el correo de contacto (sin comprobar). Su `email` es interno. */
  guest?: { email: string } | null;
  /** scrypt$N$r$p$sal$hash. Sin contraseña, la cuenta entra solo con código por correo. */
  passwordHash?: string;
  /** Cuándo demostró que el correo es suyo (código, enlace de recuperación, Google o Discord). */
  emailVerifiedAt?: string | null;
  /** Cuentas de Google o Discord unidas: solo su identificador, nunca sus tokens. */
  social?: Partial<Record<SocialProvider, { sub: string; at: string }>>;
  /** Sube al cambiar o restablecer la contraseña: invalida las sesiones abiertas. */
  sessionVersion?: number;
  /** 2FA del panel (solo cuentas de ADMIN_EMAILS): secreto cifrado de la app de autenticación. */
  adminTotp?: { secret: string; enabledAt: string; lastStep: number | null } | null;
  /** Registro de 2FA en curso (tras validar la clave del panel); vence a los 15 minutos. */
  adminTotpPending?: { secret: string; createdAt: string } | null;
  failedLogins?: number;
  lockedUntil?: string | null;
  /** Programa de referidos: código propio, quién lo invitó y cuándo. */
  referralCode?: string;
  referredBy?: string | null;
  referredAt?: string | null;
  membership?: MembershipState | null;
  /** Si alguna vez fue miembro (el primer mes rebajado es solo una vez). */
  everMember?: boolean;
  /** Códigos promocionales ya usados en una compra pagada. */
  promosUsed?: string[];
  /** Cuenta eliminada por su titular: datos personales borrados, pedidos conservados (obligación contable). */
  deletedAt?: string | null;
  /** Bloqueado por el equipo (contracargo o fraude): no puede hacer pedidos ni pagos nuevos. */
  blocked?: { at: string; by: string; reason: string } | null;
  /** Pedidos que hizo antes, por fuera de la página, anotados a mano por el equipo: solo cuentan para el nivel, no para Finanzas. */
  priorOrders?: number;
}

export interface PasswordReset {
  tokenHash: string;
  userId: string;
  expiresAt: string;
  usedAt: string | null;
}

export interface LoginCode {
  email: string;
  codeHash: string;
  expiresAt: string;
  attempts: number;
}

// ---------- Robux: verificación del pase ----------

export interface RobloxRecipient {
  userId: number;
  username: string;
  displayName: string;
  avatarUrl: string | null;
}

export interface PassVerification {
  id: string;
  userId: string;
  recipientUserId: number;
  passId: number;
  passName: string;
  universeId: number | null;
  experienceName: string | null;
  iconUrl: string | null;
  net: number;
  requiredGross: number;
  observedGross: number | null;
  policyId: string;
  status: "valid" | "invalid";
  problems: string[];
  verifiedAt: string;
  expiresAt: string;
  /** Una verificación consumida por un pedido ya no se reutiliza en otro. */
  consumedByOrderId: string | null;
}

// ---------- Cotizaciones y pedidos ----------

export interface QuoteLine {
  id: string;
  kind: "item" | "robux" | "membership";
  productKey?: string;
  gameSlug?: string;
  name: string;
  image: string | null;
  quantity: number;
  unitPriceMinor: number;
  totalMinor: number;
  recipient: RobloxRecipient;
  membership?: { plan: MembershipPlan };
  robux?: {
    net: number;
    method: RobuxMethod;
    gross: number | null;
    policyId: string | null;
    passId: number | null;
    verificationId: string | null;
  };
}

export interface FeeOption {
  method: PaymentMethodId;
  name: string;
  available: boolean;
  reason?: string;
  feeMinor: number;
  totalMinor: number;
  /** Este medio permite contracargos: se pide el titular y su aceptación antes de pagar. */
  needsSignature?: boolean;
}

/** Lo que aceptó el cliente antes de pagar con un medio que permite contracargos. */
export interface OrderSignature {
  at: string;
  name: string;
  /** Solo en pedidos anteriores al 24/12/2026, cuando se firmaba a mano. */
  strokes?: Stroke[];
  version: string;
  statements: string[];
}

export interface Quote {
  id: string;
  userId: string;
  createdAt: string;
  expiresAt: string;
  currency: CurrencyCode;
  country: CountryCode;
  lines: QuoteLine[];
  subtotalMinor: number;
  discountMinor: number;
  discountReason?: DiscountReason | null;
  /** Código promocional aplicado en esta cotización. */
  promoCode?: string | null;
  balanceAvailableMinor: number;
  methods: FeeOption[];
}

export interface OrderEvent {
  at: string;
  area: "order" | "payment" | "fulfillment" | "refund" | "reward";
  status: string;
  actor: "system" | "customer" | "admin" | "provider";
  note?: string;
  lineId?: string;
}

export interface OrderLine extends QuoteLine {
  fulfillment: FulfillmentStatus;
  /** Fotos de la entrega (archivos en .data/evidence). */
  photos?: Array<{ id: string; at: string }>;
}

export interface Order {
  id: string;
  code: string;
  userId: string;
  createdAt: string;
  updatedAt: string;
  demo: boolean;
  country: CountryCode;
  currency: CurrencyCode;
  quoteId: string;
  /** Copia inmutable de lo que el cliente aceptó. */
  accepted: {
    at: string;
    lines: QuoteLine[];
    subtotalMinor: number;
    discountMinor: number;
    discountReason?: DiscountReason | null;
    promoCode?: string | null;
    feeMinor: number;
    balanceAppliedMinor: number;
    totalMinor: number;
    paymentMethod: PaymentMethodId;
    paymentMethodName: string;
    /** Versión de los términos vigente al aceptar. */
    termsVersion?: string;
  };
  signature?: OrderSignature | null;
  /** Desde dónde se hizo el pedido: prueba ante un contracargo. Solo la ve el equipo. */
  client?: { ip: string; userAgent: string; /** País aproximado por zona horaria. */ country?: string } | null;
  chargeback?: { at: string; by: string; note: string; status: "open" | "won" | "lost"; resolvedAt?: string } | null;
  lines: OrderLine[];
  payment: PaymentStatus;
  paymentExpiresAt: string;
  idempotencyKey: string;
  history: OrderEvent[];
  reviewed: boolean;
  /** El cliente lo canceló antes de pagar. */
  cancelledAt?: string | null;
}

export interface PaymentAttempt {
  id: string;
  orderId: string;
  provider: string;
  providerRef: string;
  /** Id del pago en la pasarela (llega al crear el pago o en el primer aviso). */
  externalId?: string | null;
  /** Página de pago de la pasarela, para retomar el mismo intento sin crear otro cobro. */
  redirectUrl?: string;
  method: PaymentMethodId;
  amountMinor: number;
  currency: CurrencyCode;
  status: AttemptStatus;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
  idempotencyKey: string;
  refunds: Array<{ id: string; amountMinor: number; status: "pending" | "succeeded" | "failed"; at: string; reason: string }>;
  /** Transferencia directa: el cliente avisó que ya pagó (con la referencia del banco). La revisa una persona. */
  claim?: { at: string; reference: string; payer: string; bank: string } | null;
  /** Transferencia directa rechazada: motivo visible para el cliente. */
  rejection?: string | null;
}

export interface WebhookEvent {
  id: string;
  provider: string;
  receivedAt: string;
  type: string;
  providerRef: string;
  outcome: "applied" | "ignored_stale" | "rejected";
  detail: string;
}

export interface Fulfillment {
  id: string;
  /** Una sola entrega por línea de pedido: evita entregar dos veces por un reintento. */
  uniqueKey: string;
  orderId: string;
  lineId: string;
  status: FulfillmentStatus;
  instructions: string;
  attempts: number;
  evidence: Array<{ at: string; by: string; note: string }>;
  updatedAt: string;
  /** Cliente con membresía: va primero en la cola de entregas. */
  priority?: boolean;
  /** Motivo para revisar antes de entregar (p. ej. monto alto o cuenta nueva). */
  review?: string | null;
}

// ---------- Soporte ----------

export interface Conversation {
  id: string;
  userId: string;
  createdAt: string;
  updatedAt: string;
  mode: "assistant" | "human";
  status: "open" | "waiting_human" | "closed";
  orderCode: string | null;
  messages: Array<{ id: string; role: "user" | "assistant" | "agent" | "system"; text: string; at: string; links?: Array<{ href: string; label: string }>; source?: "ai" | "rules" | "human" }>;
}

// ---------- Existentes ----------

export interface Review {
  id: string;
  name: string;
  rating: number;
  comment: string;
  createdAt: string;
  status: "pending" | "approved" | "rejected";
  verified: boolean;
  demo: boolean;
  orderCode?: string;
  country?: CountryCode;
  gameSlug?: string;
  /** Autor (nunca se publica). */
  userId?: string;
  /** Venta por fuera que respalda «Compra verificada» (nunca se publica). */
  externalSaleId?: string;
}

export interface AuditLog {
  id: string;
  at: string;
  actor: string;
  action: string;
  detail: string;
}

export interface FaqItem {
  id: string;
  q: string;
  a: string;
}

export interface Settings {
  supportHours: string;
  /** Pagos: pausa de emergencia y revisión de pedidos grandes antes de entregar. */
  payments: PaymentSafety;
  /** Cuentas para la transferencia directa (se muestran al cliente al pagar). Vacío = método no disponible. */
  manualTransfer: ManualTransferSettings;
  /** Comunidad: enlace de invitación de Discord e Instagram (vacío = no se muestra). */
  community: { discordUrl: string | null; instagramUrl: string | null };
  supportTimezone: string;
  deliveredRobuxClaim: string | null;
  /** Tarifa de Dussets por Robux para ítems de juego, por moneda. */
  itemRates: ItemRates;
  /** Precio de Robux sueltos por moneda (calculadora). */
  robuxPricing: Partial<Record<CurrencyCode, RobuxPricing>>;
  /** Cargo de cada método de pago en puntos básicos + fijo. Cero hasta que Dussets lo defina. */
  paymentFees: Partial<Record<PaymentMethodId, { bps: number; fixedMinor: number }>>;
  rewards: RewardRules;
  quoteTtlMinutes: number;
  paymentTtlMinutes: number;
  verificationTtlMinutes: number;
  referral: ReferralRules;
  membership: MembershipRules;
  /** Finanzas internas de los socios (solo /admin → Finanzas). */
  finance?: FinanceSettings;
  /** Códigos promocionales que el cliente escribe al pagar. */
  promos?: PromoCode[];
}

export interface Db {
  version: 2;
  /** Huella del catálogo sincronizado por última vez. */
  catalogFingerprint?: string;
  /** Cambios de configuración ya aplicados una vez: lo que Dussets cambie después en /admin se respeta. */
  applied?: string[];
  countries: Country[];
  deliveryMethods: DeliveryMethod[];
  paymentMethods: PaymentMethod[];
  prices: RegionalPrice[];
  games: Game[];
  products: Product[];
  users: User[];
  loginCodes: LoginCode[];
  passwordResets: PasswordReset[];
  sessions: Session[];
  verifications: PassVerification[];
  quotes: Quote[];
  orders: Order[];
  attempts: PaymentAttempt[];
  webhooks: WebhookEvent[];
  fulfillments: Fulfillment[];
  ledger: LedgerEntry[];
  conversations: Conversation[];
  reviews: Review[];
  faqs: FaqItem[];
  audit: AuditLog[];
  settings: Settings;
  /** CRM: notas y etiquetas del equipo por cliente (solo /admin). */
  crm?: Record<string, CrmNote>;
  /** Ventas hechas por fuera de la página, registradas por el equipo. */
  externalSales?: ExternalSale[];
  /** Grupos de Roblox: primera vez que la tienda vio a cada miembro (solo si Roblox no da la fecha exacta). */
  groupSeen?: Record<string, { syncedAt: string; members: Record<string, string> }>;
}

const DEFAULT_FAQS: FaqItem[] = [
  {
    id: "metodos",
    q: "¿Cómo funcionan los métodos de entrega?",
    a: "Por Grupo, te unes a nuestro grupo de Roblox y, cuando llevas 14 días dentro, ya puedes comprar y recibes los Robux desde el grupo. Por Gamepass, creas un pase con el precio exacto que te indicamos; lo verificamos antes de que pagues y, después del pago, lo compramos. Roblox se queda con su 30 % y deja los Robux como pendientes.",
  },
  {
    id: "plazo",
    q: "¿Cuánto tarda un pedido?",
    a: "Por Grupo, primero debes llevar 14 días en nuestro grupo de Roblox: antes de eso la tienda no te deja comprar por ese método. Después, enviamos los Robux al confirmar tu pago. Por Gamepass, Roblox muestra los Robux como pendientes durante unos días antes de que puedas usarlos. Los ítems de juegos se entregan dentro del juego y cada pedido muestra su estado real.",
  },
  {
    id: "pagos",
    q: "¿Qué métodos de pago aceptan?",
    a: "Los métodos y su cargo aparecen en el resumen antes de pagar, según tu país y moneda.",
  },
  {
    id: "contrasena",
    q: "¿Necesitan mi contraseña de Roblox?",
    a: "No. Nunca pedimos tu contraseña, tu código de verificación ni las cookies de tu sesión. Solo tu nombre de usuario de Roblox. Si alguien te pide la contraseña en nuestro nombre, no se la des.",
  },
  {
    id: "estado",
    q: "¿Cómo consulto el estado de mi pedido?",
    a: "Entra a tu cuenta y abre Pedidos. Cada pedido muestra por separado el pago y la entrega, con fecha y siguiente paso.",
  },
  {
    id: "problema",
    q: "¿Qué ocurre si tengo un problema con mi pedido?",
    a: "Escríbenos desde el asistente con tu código de pedido. Revisamos el caso con el historial real. Abrir una conversación no significa que el reembolso ya esté aprobado.",
  },
  {
    id: "riesgos",
    q: "¿Qué riesgos debo conocer?",
    a: "Roblox tiene sus propias reglas sobre los Robux y los ítems y puede cambiarlas. Lee los Términos de uso de Roblox antes de comprar. Dussets Store es una tienda independiente y no está afiliada ni respaldada por Roblox Corporation.",
  },
];

const DEMO_REVIEWS: Array<Pick<Review, "name" | "rating" | "comment" | "country">> = [
  { name: "Ma***R", rating: 5, comment: "Elegí Grupo, pagué por Nequi y en el panel vi cada cambio de estado.", country: "CO" },
  { name: "Va***M", rating: 5, comment: "Me explicaron lo del pendiente del Gamepass antes de pagar.", country: "CO" },
  { name: "Sa***X", rating: 4, comment: "Tardó lo que decía la página. Me hubiera gustado un aviso por correo.", country: "CO" },
  { name: "La***z", rating: 5, comment: "Por fin una página que muestra el precio en pesos antes de pedir nada.", country: "CO" },
  { name: "Ke***n", rating: 5, comment: "Nunca me pidieron la contraseña. Solo el usuario de Roblox.", country: "CO" },
];

export interface PaymentSafety {
  /** Pausa de emergencia: no se crean pedidos ni pagos nuevos (los avisos de pagos ya hechos sí se procesan). */
  paused: boolean;
  pausedReason: string | null;
  /** Pedidos que valen más que esta cantidad de Robux (a precio de Grupo) quedan marcados para revisar antes de entregar. */
  reviewAboveRobux: number;
  /** Máximo de pedidos sin pagar por cuenta en 24 horas (frena compras automatizadas). */
  maxUnpaidPerDay: number;
  /** Clientes nuevos con medios que permiten contracargos: máximo en Robux por día. */
  riskyNewMaxRobux?: number;
  /** Colchón por cambio de moneda de dLocal Go fuera de Colombia, en puntos básicos. */
  dlocalFxBps?: number;
}
export const DEFAULT_RISKY_NEW_MAX = 2_000;
export const DEFAULT_PAYMENT_SAFETY: PaymentSafety = { paused: false, pausedReason: null, reviewAboveRobux: 20_000, maxUnpaidPerDay: 5, riskyNewMaxRobux: DEFAULT_RISKY_NEW_MAX, dlocalFxBps: 0 };

export interface TransferAccount {
  /** Banco o app: "Nequi", "Bancolombia", "Llave Bre-B"… */
  bank: string;
  /** "Ahorros", "Celular", "Llave"… */
  kind: string;
  number: string;
  holder: string;
}
export interface ManualTransferSettings {
  accounts: TransferAccount[];
  /** Horas que tiene el cliente para transferir y avisar. */
  payHours: number;
}
export const DEFAULT_MANUAL_TRANSFER: ManualTransferSettings = { accounts: [], payHours: 6 };

export const SUPPORT_24H = "Todos los días, las 24 horas";

/** Niveles por pedidos completados: beneficio pequeño que sube con cada nivel; Bronce no da beneficio. */
export const DEFAULT_LEVELS: RewardRules["levels"] = [
  { name: "Bronce", minOrders: 0, cashbackBonusBps: 0 },
  { name: "Plata", minOrders: 3, cashbackBonusBps: 25 },
  { name: "Oro", minOrders: 8, cashbackBonusBps: 50 },
  { name: "Platino", minOrders: 15, cashbackBonusBps: 75 },
  { name: "Diamante", minOrders: 30, cashbackBonusBps: 100 },
];

export const DEFAULT_COMMUNITY = { discordUrl: "https://discord.gg/AFpKUDbAJR", instagramUrl: null as string | null };

export const DEFAULT_SETTINGS: Settings = {
  supportHours: SUPPORT_24H,
  community: DEFAULT_COMMUNITY,
  manualTransfer: DEFAULT_MANUAL_TRANSFER,
  payments: DEFAULT_PAYMENT_SAFETY,
  supportTimezone: "America/Bogota",
  deliveredRobuxClaim: null,
  // 25 COP por Robux: la misma tarifa del paquete de 200 Robux por Grupo ($5.000).
  itemRates: { COP: { minorPerRobux: 25, roundToMinor: 50 } },
  robuxPricing: structuredClone(ROBUX_PRICES),


  paymentFees: { nequi: { bps: 0, fixedMinor: 0 }, bancolombia: { bps: 0, fixedMinor: 0 }, binance: { bps: 0, fixedMinor: 0 }, paypal: { bps: 0, fixedMinor: 0 } },
  rewards: {
    cashbackBps: 100,
    xpPerMajorUnits: { unitMinor: 1_000, xp: 1 },
    levels: DEFAULT_LEVELS,
    demo: true,
  },
  quoteTtlMinutes: 15,
  paymentTtlMinutes: 30,
  verificationTtlMinutes: 20,
  referral: DEFAULT_REFERRAL,
  membership: DEFAULT_MEMBERSHIP,
  finance: DEFAULT_FINANCE,
  promos: DEFAULT_PROMOS,
};

// ---------- Semilla del catálogo (data/catalog, generada por scripts/import-catalog.mjs) ----------

type SeedProduct = Omit<Product, "description" | "itemType" | "published" | "availability" | "featured" | "priceOverride" | "delivery" | "related">;

function loadCatalogSeed(): { games: Game[]; products: SeedProduct[] } {
  const dir = path.resolve(/*turbopackIgnore: true*/ process.cwd(), "data/catalog");
  try {
    return {
      games: JSON.parse(readFileSync(path.join(dir, "games.json"), "utf8")) as Game[],
      products: JSON.parse(readFileSync(path.join(dir, "products.json"), "utf8")) as SeedProduct[],
    };
  } catch {
    return { games: [], products: [] };
  }
}

/** Tipo de producto inicial. Conservador: solo se clasifica cuando la evidencia lo permite. */
function initialItemType(p: SeedProduct): ItemType {
  if (p.robloxKind === "gamepass") return "gamepass";
  if (p.commercialCategory === "Permanent Fruits") return "permanent_fruit";
  if (/boost|potion|spin|key|crate|box/i.test(p.name) && p.robloxKind === "developer-product") return "consumable";
  if (/money|coins|gems|cash|tokens|fragments/i.test(p.name) && p.robloxKind === "developer-product") return "game_currency";
  if (/bundle/i.test(p.name)) return "bundle";
  return "unclassified";
}

/**
 * Inserta o actualiza el catálogo importado sin tocar lo que administra Dussets.
 * Clave estable: Product.key / Game.slug. Repetirlo no crea duplicados.
 */
/** Huella del catálogo en disco: si cambia (p. ej. tras scripts/update-roblox-catalog.mjs), se vuelve a sincronizar. */
let fingerprintMemo: { stamp: string; value: string } | null = null;
function catalogFingerprint(): string {
  const dir = path.resolve(/*turbopackIgnore: true*/ process.cwd(), "data/catalog");
  try {
    const files = [path.join(dir, "games.json"), path.join(dir, "products.json")];
    // Solo se vuelve a leer y calcular si cambió la fecha o el tamaño de los archivos.
    const stamp = files.map((f) => { const st = statSync(f); return `${st.mtimeMs}:${st.size}`; }).join("|");
    if (fingerprintMemo?.stamp !== stamp) {
      const h = createHash("sha256");
      for (const f of files) h.update(readFileSync(f));
      fingerprintMemo = { stamp, value: h.digest("hex").slice(0, 16) };
    }
    return fingerprintMemo.value;
  } catch {
    return "";
  }
}

export function syncCatalog(db: Db): { added: number; updated: number } {
  const seed = loadCatalogSeed();
  db.catalogFingerprint = catalogFingerprint();
  let added = 0;
  let updated = 0;
  for (const g of seed.games) {
    const cur = db.games.find((x) => x.slug === g.slug);
    if (!cur) {
      db.games.push(g);
      added++;
    } else {
      // La publicación y la confirmación del universo son de Dussets.
      Object.assign(cur, { ...g, status: cur.status, roblox: cur.roblox?.status === "confirmed" ? cur.roblox : g.roblox });
      updated++;
    }
  }
  for (const s of seed.products) {
    const cur = db.products.find((x) => x.key === s.key);
    if (!cur) {
      db.products.push({
        ...s,
        description: null,
        itemType: initialItemType(s),
        published: true,
        availability: s.roblox?.isForSale === false ? "unavailable" : "available",
        autoUnavailable: s.roblox?.isForSale === false || undefined,
        featured: false,
        priceOverride: {},
        delivery: {
          kind: "unset",
          requiresOnline: true,
          recipientRequirements: null,
          giftingStatus: "pending",
          evidence: [],
          source: null,
          checkedAt: null,
        },
        related: [],
      });
      added++;
    } else {
      const keepRoblox = cur.roblox?.status === "confirmed" ? cur.roblox : s.roblox;
      Object.assign(cur, { ...s, roblox: keepRoblox, robloxKind: keepRoblox?.kind ?? s.robloxKind });
      // Lo que Roblox ya no vende no se ofrece; si vuelve a la venta, se reactiva (solo si lo desactivó la sincronización).
      if (s.roblox?.isForSale === false && cur.availability === "available") {
        cur.availability = "unavailable";
        cur.autoUnavailable = true;
      } else if (s.roblox?.isForSale !== false && cur.autoUnavailable) {
        cur.availability = "available";
        delete cur.autoUnavailable;
      }
      updated++;
    }
  }
  db.games.sort((a, b) => a.order - b.order);
  return { added, updated };
}

function seed(): Db {
  const now = Date.now();
  const db: Db = {
    version: 2,
    countries: COUNTRIES,
    deliveryMethods: DELIVERY_METHODS,
    paymentMethods: PAYMENT_METHODS,
    prices: seedPrices(),
    games: [],
    products: [],
    users: [],
    loginCodes: [],
    passwordResets: [],
    sessions: [],
    verifications: [],
    quotes: [],
    orders: [],
    attempts: [],
    webhooks: [],
    fulfillments: [],
    ledger: [],
    conversations: [],
    reviews: DEMO_REVIEWS.map((r, i) => ({
      ...r,
      id: `demo-${i + 1}`,
      createdAt: new Date(now - (i + 1) * 86_400_000 * 3).toISOString(),
      status: "approved" as const,
      verified: false,
      demo: true,
    })),
    faqs: DEFAULT_FAQS,
    audit: [],
    settings: DEFAULT_SETTINGS,
  };
  syncCatalog(db);
  editorialDefaults(db);
  return db;
}

/** Selección editorial inicial de Blox Fruits (cambiable en /admin). No son "más vendidos". */
function editorialDefaults(db: Db): void {
  const picks = ["blox-fruits/1-fruit-storage", "blox-fruits/2x-mastery", "blox-fruits/2x-money", "blox-fruits/fast-boats", "blox-fruits/dark-blade", "blox-fruits/exp-boost-1-hour"];
  for (const p of db.products) if (picks.includes(p.key)) p.featured = true;
}

/** Migración v1 -> v2: conserva ajustes, precios, reseñas y FAQ; los pedidos v1 de demostración no se migran. */
function migrate(raw: Record<string, unknown>): Db {
  if (raw.version === 2) return raw as unknown as Db;
  const fresh = seed();
  const old = raw as { prices?: RegionalPrice[]; reviews?: Review[]; faqs?: FaqItem[]; settings?: Partial<Settings>; audit?: AuditLog[] };
  if (old.prices?.length) fresh.prices = old.prices;
  if (old.reviews?.length) fresh.reviews = old.reviews;
  if (old.settings) fresh.settings = { ...DEFAULT_SETTINGS, ...old.settings, deliveredRobuxClaim: old.settings.deliveredRobuxClaim ?? null };
  fresh.audit = [{ id: crypto.randomUUID(), at: new Date().toISOString(), actor: "system", action: "db.migrate", detail: "v1 -> v2 (pedidos de demostración v1 no migrados)" }, ...(old.audit ?? [])];
  return fresh;
}

const DATA_FILE = path.resolve(/*turbopackIgnore: true*/ process.cwd(), process.env.DATA_FILE ?? ".data/db.json");

let seeding: Promise<Db> | null = null;
let queue: Promise<unknown> = Promise.resolve();

async function load(): Promise<Db> {
  try {
    const raw = JSON.parse(await fs.readFile(DATA_FILE, "utf8")) as Record<string, unknown>;
    if (raw.version !== 2) {
      const db = migrate(raw);
      await persist(db);
      return db;
    }
    const db = raw as unknown as Db;
    db.passwordResets ??= [];
    db.sessions ??= [];
    db.settings.referral ??= DEFAULT_REFERRAL;
    db.settings.membership ??= DEFAULT_MEMBERSHIP;
    db.settings.finance ??= structuredClone(DEFAULT_FINANCE);
    // Códigos promocionales nuevos: se agregan sin tocar los que Dussets ya haya cambiado.
    db.settings.promos ??= [];
    for (const p of DEFAULT_PROMOS) if (!db.settings.promos.some((x) => x.code === p.code)) db.settings.promos.push(structuredClone(p));
    db.settings.finance.premiumDiscountBps ??= DEFAULT_FINANCE.premiumDiscountBps;
    db.settings.finance.movements ??= [];
    db.settings.community ??= structuredClone(DEFAULT_COMMUNITY);
    db.settings.manualTransfer ??= structuredClone(DEFAULT_MANUAL_TRANSFER);
    db.settings.payments ??= structuredClone(DEFAULT_PAYMENT_SAFETY);
    // Catálogo actualizado en disco: precios y pases nuevos de Roblox entran sin borrar lo que administra Dussets.
    let changed = false;
    if (db.catalogFingerprint !== catalogFingerprint()) {
      syncCatalog(db);
      changed = true;
    }
    // Compra por Grupo solo con 14 días dentro (decisión de Dussets, 2026-12-21): textos guardados que decían otra cosa.
    for (const m of db.deliveryMethods) if (m.id === "group" && m.timing === "Entrega estimada: 14 a 15 días") m.timing = DELIVERY_METHODS.find((x) => x.id === "group")!.timing;
    for (const f of db.faqs) {
      f.a = f.a
        .replace("Por Grupo, te unes a nuestro grupo de Roblox y, cuando cumples el tiempo que Roblox exige, recibes los Robux desde el grupo.", "Por Grupo, te unes a nuestro grupo de Roblox y, cuando llevas 14 días dentro, ya puedes comprar y recibes los Robux desde el grupo.")
        .replace("Por Grupo, la entrega estimada es de 14 a 15 días.", "Por Grupo, primero debes llevar 14 días en nuestro grupo de Roblox: antes de eso la tienda no te deja comprar por ese método. Después, enviamos los Robux al confirmar tu pago.");
    }
    // Soporte 24 horas (decisión de Dussets): solo cambia si seguía el horario anterior por defecto.
    if (db.settings.supportHours === "Todos los días de 3:30 p. m. a 10:30 p. m.") db.settings.supportHours = SUPPORT_24H;
    // Niveles por XP → niveles por pedidos completados.
    if (db.settings.rewards.levels.some((l) => typeof (l as { minOrders?: number }).minOrders !== "number")) db.settings.rewards.levels = structuredClone(DEFAULT_LEVELS);
    db.settings.membership.wholesaleFromRobux ??= DEFAULT_MEMBERSHIP.wholesaleFromRobux;
    // Plus en otras monedas: se agregan las que falten sin tocar las que Dussets ya haya fijado.
    db.settings.membership.prices = { ...DEFAULT_MEMBERSHIP.prices, ...db.settings.membership.prices };
    // El extra de Plus bajó de +2 % a +1 % (decisión de Dussets); solo se ajusta si seguía el valor anterior.
    if (db.settings.membership.cashbackBonusBps === 200) db.settings.membership.cashbackBonusBps = DEFAULT_MEMBERSHIP.cashbackBonusBps;
    // Precio por volumen de Gamepass (26 desde 2.000), si la base es anterior a este tramo.
    if (db.settings.robuxPricing.COP && !db.settings.robuxPricing.COP.tiers) db.settings.robuxPricing.COP.tiers = { gamepass: [{ fromRobux: 2_000, minorPerRobux: 26 }] };
    // Precios de Robux en otras monedas y países nuevos (Chile), sin tocar lo que ya exista.
    for (const [cur, pr] of Object.entries(DEFAULT_SETTINGS.robuxPricing)) {
      const k = cur as CurrencyCode;
      if (!db.settings.robuxPricing[k]) db.settings.robuxPricing[k] = structuredClone(pr);
    }
    for (const c of COUNTRIES) if (!db.countries.some((x) => x.code === c.code)) db.countries.push(structuredClone(c));
    for (const m of PAYMENT_METHODS) {
      const cur = db.paymentMethods.find((x) => x.id === m.id);
      if (cur) for (const c of m.countries) if (!cur.countries.includes(c)) cur.countries.push(c);
      if (cur && m.id === "dlocalgo") {
        for (const c of m.currencies) if (!cur.currencies.includes(c)) cur.currencies.push(c);
        // Antes mezclaba tarjeta y transferencia; ahora es solo transferencia y la tarjeta va aparte.
        if (cur.name === "dLocal Go · tarjeta o transferencia") {
          cur.name = m.name;
          cur.countries = [...m.countries];
          changed = true;
        }
      }
      // Binance pasó de método simulado a pago manual real (USDT por Binance Pay, confirmado en /admin).
      if (cur && m.id === "binance" && !cur.live) {
        cur.live = true;
        if (cur.name === "Binance") cur.name = m.name;
        changed = true;
      }
    }
    // Métodos de pago nuevos (p. ej. pasarelas añadidas después de crear la base): se agregan sin tocar los existentes.
    const missing = PAYMENT_METHODS.filter((m) => !db.paymentMethods.some((x) => x.id === m.id));
    if (missing.length) db.paymentMethods = [...missing, ...db.paymentMethods];
    // Decisión de Dussets (24/12/2026): todos los métodos encendidos menos PayPal. Se aplica una sola vez.
    if (!db.applied?.includes("metodos-2026-12-24")) {
      for (const m of db.paymentMethods) m.enabled = m.id !== "paypal";
      db.applied = [...(db.applied ?? []), "metodos-2026-12-24"];
      changed = true;
    }
    // Decisión de Dussets (24/12/2026): sin Wompi ni Mercado Pago. También una sola vez.
    if (!db.applied.includes("sin-wompi-mercadopago")) {
      for (const m of db.paymentMethods) if (m.id === "wompi" || m.id === "mercadopago") m.enabled = false;
      db.applied.push("sin-wompi-mercadopago");
      changed = true;
    }
    // Decisión de Dussets (24/12/2026): Perú sin tarjeta mientras no se pueda activar 3D Secure. Una sola vez.
    if (!db.applied.includes("peru-sin-tarjeta")) {
      const card = db.paymentMethods.find((m) => m.id === "dlocalgo_card");
      if (card) {
        card.countries = card.countries.filter((c) => c !== "PE");
        card.currencies = card.currencies.filter((c) => c !== "PEN");
      }
      db.applied.push("peru-sin-tarjeta");
      changed = true;
    }
    // Decisión de Dussets (28/12/2026): dLocal Go rechazó la cuenta. Se apaga una sola vez; la conexión queda en el código.
    if (!db.applied.includes("sin-dlocalgo")) {
      for (const m of db.paymentMethods) if (m.id.startsWith("dlocalgo")) m.enabled = false;
      db.applied.push("sin-dlocalgo");
      changed = true;
    }
    if (missing.length || changed) await persist(db);
    return db;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
    seeding ??= (async () => {
      const fresh = seed();
      await persist(fresh);
      return fresh;
    })().finally(() => {
      seeding = null;
    });
    return seeding;
  }
}

async function persist(db: Db): Promise<void> {
  await fs.mkdir(path.dirname(DATA_FILE), { recursive: true });
  const tmp = `${DATA_FILE}.${process.pid}.${crypto.randomUUID()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(db), "utf8");
  await fs.rename(tmp, DATA_FILE);
}

// ---------- Caché en memoria ----------
// Leer y decodificar el archivo completo en cada visita hacía que con 10 personas a la vez cada página
// tardara ~2 s. Ahora la base se lee una vez y queda en memoria; se vuelve a leer solo si el archivo cambió
// por fuera (fecha o tamaño) o cambió el catálogo en disco. La copia en memoria está congelada: nadie puede
// modificarla sin pasar por mutateDb (que trabaja sobre un borrador y guarda todo o nada).

let memo: { stamp: string; catalog: string; db: Db } | null = null;

async function fileStamp(): Promise<string> {
  try {
    const st = await fs.stat(DATA_FILE);
    return `${st.mtimeMs}:${st.size}`;
  } catch {
    return "";
  }
}

function deepFreeze<T>(o: T): T {
  if (o && typeof o === "object" && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const v of Object.values(o as Record<string, unknown>)) deepFreeze(v);
  }
  return o;
}

async function current(): Promise<Db> {
  const stamp = await fileStamp();
  const catalog = catalogFingerprint();
  if (memo && stamp && memo.stamp === stamp && memo.catalog === catalog) return memo.db;
  const db = await load();
  memo = { stamp: await fileStamp(), catalog: catalogFingerprint(), db: deepFreeze(db) };
  return memo.db;
}

/** Lectura (solo lectura: el objeto está congelado). Para cambiar algo, usa mutateDb. */
export async function readDb(): Promise<Db> {
  await queue;
  return current();
}

// Tareas que deben ocurrir SOLO si la escritura se guardó (correos al cliente, alertas). Si la función
// lanza un error, se descartan junto con el borrador.
let commitHooks: Array<() => unknown> = [];
export function onCommit(fn: () => unknown): void {
  commitHooks.push(fn);
}

/** Escritura serializada: la función recibe un borrador; si lanza un error no se guarda nada. */
export function mutateDb<T>(fn: (db: Db) => T | Promise<T>): Promise<T> {
  const run = queue.then(async () => {
    commitHooks = [];
    const draft = structuredClone(await current()) as Db;
    let result: T;
    try {
      result = await fn(draft);
    } catch (e) {
      commitHooks = [];
      throw e;
    }
    await persist(draft);
    const hooks = commitHooks;
    commitHooks = [];
    // Después de guardar y sin bloquear la respuesta: un correo lento o caído no deshace la operación.
    setTimeout(() => {
      for (const h of hooks) Promise.resolve().then(h).catch((err) => console.error("[después de guardar]", err instanceof Error ? err.message : "error"));
    }, 0);
    memo = { stamp: await fileStamp(), catalog: catalogFingerprint(), db: deepFreeze(draft) };
    // Lo que devuelve la función se entrega como copia: quien lo reciba puede usarlo sin tocar la caché.
    return structuredClone(result);
  });
  queue = run.catch(() => undefined);
  return run;
}

export function newId(prefix = ""): string {
  return prefix + crypto.randomUUID();
}

const CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
export function newOrderCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  let s = "";
  for (const b of bytes) s += CODE_ALPHABET[b % CODE_ALPHABET.length];
  return `DS-${s}`;
}

export function audit(db: Db, actor: string, action: string, detail: string): void {
  db.audit.unshift({ id: newId(), at: new Date().toISOString(), actor, action, detail });
  if (db.audit.length > 2000) db.audit.length = 2000;
}
