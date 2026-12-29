// Reglas de validación de un pase de Roblox para recibir Robux por Gamepass.
// Funciones puras: el servidor las aplica a datos que él mismo pidió a Roblox, nunca a datos del navegador.

export interface PassFacts {
  passId: number;
  name: string;
  /** "Game Pass" en product-info; cualquier otro tipo no sirve. */
  productType: string;
  isForSale: boolean;
  /** Precio por defecto en Robux; null si Roblox no lo devuelve. */
  priceInRobux: number | null;
  creatorType: "User" | "Group" | string;
  /** Id del usuario o grupo dueño. */
  creatorTargetId: number;
  creatorName: string;
  universeId: number | null;
  experienceName: string | null;
  iconImageUrl: string | null;
  /** Juego del pase. Sin este dato (undefined) no se evalúa. */
  access?: GameAccess;
}

export interface GameAccess {
  /** El juego aparece entre los públicos de la persona. */
  isPublic: boolean;
  /** Edad según el cuestionario; null si Roblox no respondió (no se bloquea por eso). */
  age: GameAge | null;
}
export interface GameAge {
  /** Respondió el cuestionario de contenido. */
  rated: boolean;
  minimumAge: number;
}

export type PassProblem =
  | "not_a_pass"
  | "group_owned"
  | "not_owner"
  | "not_for_sale"
  | "price_unknown"
  | "price_too_low"
  | "price_too_high"
  | "not_public"
  | "not_rated"
  | "adults_only";

/** Problemas del juego (no del pase): se arreglan en Publish settings. */
export const GAME_PROBLEMS: readonly PassProblem[] = ["not_public", "not_rated", "adults_only"];

export interface PassEvaluation {
  /** true solo si todas las comprobaciones verificables pasan. */
  ok: boolean;
  problems: PassProblem[];
  required: number;
  observed: number | null;
  /**
   * Managed Pricing (precio regional) no se puede leer con las APIs públicas: siempre queda "unverified".
   * Se comprueba al ejecutar la entrega con el precio que ve la cuenta compradora.
   */
  managedPricing: "unverified";
}

/**
 * Exige precio EXACTO. Un precio mayor también se rechaza: Dussets pagaría más Robux de los cotizados
 * y el cliente recibiría más de lo pagado; el pedido debe corresponder a la cotización.
 */
export function evaluatePass(facts: PassFacts, recipientUserId: number, requiredGross: number): PassEvaluation {
  const problems: PassProblem[] = [];
  if (facts.productType !== "Game Pass") problems.push("not_a_pass");
  if (facts.creatorType === "Group") problems.push("group_owned");
  else if (facts.creatorType !== "User" || facts.creatorTargetId !== recipientUserId) problems.push("not_owner");
  if (!facts.isForSale) problems.push("not_for_sale");
  if (facts.priceInRobux == null) problems.push("price_unknown");
  else if (facts.priceInRobux < requiredGross) problems.push("price_too_low");
  else if (facts.priceInRobux > requiredGross) problems.push("price_too_high");
  // El juego solo importa si el pase es de la persona: si no, el problema es otro.
  if (facts.access && !problems.includes("not_owner") && !problems.includes("group_owned")) {
    if (!facts.access.isPublic) problems.push("not_public");
    else if (facts.access.age && !facts.access.age.rated) problems.push("not_rated");
    else if (facts.access.age && facts.access.age.minimumAge >= 18) problems.push("adults_only");
  }
  return { ok: problems.length === 0, problems, required: requiredGross, observed: facts.priceInRobux, managedPricing: "unverified" };
}

export const PROBLEM_TEXT: Record<PassProblem, string> = {
  not_a_pass: "Ese enlace no es un pase (Game Pass) de Roblox.",
  group_owned: "Este pase pertenece a un grupo: los Robux irían al grupo, no a tu cuenta. Crea el pase en una experiencia tuya.",
  not_owner: "Este pase no pertenece a la cuenta que elegiste.",
  not_for_sale: "El pase no está a la venta. Actívalo en Ventas (Sales).",
  price_unknown: "Roblox no devolvió el precio del pase. Revisa que esté a la venta y vuelve a verificar.",
  price_too_low: "El precio del pase es menor que el requerido.",
  price_too_high: "El precio del pase es mayor que el requerido. Ponlo exacto para que coincida con tu pedido.",
  not_public: "Tu juego no está en público. Ábrelo a mayores de 16 en Ajustes de publicación → Administrar audiencia (Publish settings → Manage Audience).",
  not_rated: "A tu juego le falta el cuestionario de contenido. Respóndelo en Ajustes de publicación → Clasificaciones de contenido (Publish settings → Content ratings).",
  adults_only: "Tu juego quedó solo para mayores de 18. Revisa el cuestionario para que quede en 16+.",
};

/** Extrae el id de un enlace o texto pegado: roblox.com/game-pass/123/... o solo el número. */
export function parsePassId(input: string): number | null {
  const s = input.trim();
  const m = s.match(/^(\d{1,15})$/) ?? s.match(/roblox\.com\/(?:[a-z]{2}\/)?game-pass\/(\d{1,15})/i);
  if (!m) return null;
  const id = Number(m[1]);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

/** Usuario de Roblox: 3 a 20 caracteres, letras, números y como máximo un guion bajo que no va al inicio ni al final. */
export const ROBLOX_USERNAME = /^(?=.{3,20}$)[A-Za-z0-9]+(?:_[A-Za-z0-9]+)?$/;
