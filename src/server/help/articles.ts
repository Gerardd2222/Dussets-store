// Centro de ayuda de Dussets. Versionado: cada cambio sube HELP_VERSION y la fecha de revisión.
// Los pasos de Roblox se tomaron de la documentación oficial revisada el 2026-12-13:
//   create.roblox.com/docs/production/monetization/passes
//   create.roblox.com/docs/production/monetization/regional-pricing
//   create.roblox.com/docs/get-started/monetization

import { ROBLOX_GROUPS } from "../domain/groups.ts";

export const HELP_VERSION = "2026-12-21.2";

export interface HelpArticle {
  slug: string;
  title: string;
  summary: string;
  topic: "robux" | "items" | "orders" | "account" | "safety";
  steps?: string[];
  body: string[];
  links?: Array<{ href: string; label: string }>;
  /** Llevan al cliente a volver a verificar su pase. */
  verifyCta?: boolean;
  sources?: string[];
}

export const HELP_ARTICLES: HelpArticle[] = [
  {
    slug: "identificar-cuenta-roblox",
    title: "Cómo encontrar tu usuario de Roblox",
    summary: "El nombre de usuario (no el nombre visible) es el que necesitamos.",
    topic: "account",
    steps: [
      "Abre Roblox y entra a tu perfil.",
      "Debajo de tu nombre visible aparece tu usuario con @ (por ejemplo @tu_usuario).",
      "Escríbelo sin la @ en Dussets. Te mostramos tu avatar para que confirmes que es tu cuenta.",
    ],
    body: [
      "El nombre visible puede repetirse y cambiar; el usuario y su número de cuenta no. Guardamos el número de cuenta para que la entrega llegue a la cuenta correcta aunque cambies tu nombre visible.",
      "Nunca te pediremos la contraseña, el código de verificación ni las cookies de tu sesión.",
    ],
  },
  {
    slug: "crear-experiencia",
    title: "Crear y publicar una experiencia",
    summary: "Roblox exige una experiencia publicada para poder crear pases.",
    topic: "robux",
    steps: [
      "Entra a Roblox Studio con tu cuenta y crea una experiencia (puede ser la plantilla vacía Baseplate).",
      "Elige Archivo → Publicar en Roblox y ponle un nombre.",
      "En el Creator Hub, en la configuración de la experiencia, déjala accesible (pública).",
    ],
    body: ["Según la documentación de Roblox, antes de crear un pase la experiencia debe estar publicada y accesible."],
    links: [{ href: "https://create.roblox.com/dashboard/creations", label: "Abrir Creations en el Creator Hub" }],
    sources: ["https://create.roblox.com/docs/production/monetization/passes"],
  },
  {
    slug: "juego-publico",
    title: "Poner tu juego en público (16+)",
    summary: "Para que veamos y compremos tu pase, tu juego debe tener el cuestionario respondido y estar abierto al público.",
    topic: "robux",
    steps: [
      "Creator Hub → Creations → tu juego → Publish settings → Content ratings → Get a rating, y responde el cuestionario.",
      "Crea el pase y ponle el precio exacto (ver las otras guías).",
      "Publish settings → Manage Audience → Manage access → pestaña Public: deja Friends apagado y pulsa Save Changes.",
      "Vuelve a Dussets y verifica tu pase.",
    ],
    body: [
      "Con el juego abierto a mayores de 16 años basta. El pago de 1.000 Robux es solo para llegar a todas las edades: no lo necesitas para vendernos el pase.",
      "Roblox pide que la cuenta tenga al menos 2 días y que compruebes tu edad. Hazlo solo dentro de Roblox: nosotros nunca te lo pedimos.",
    ],
    links: [{ href: "https://create.roblox.com/dashboard/creations", label: "Abrir Creations en el Creator Hub" }],
    verifyCta: true,
    sources: ["https://create.roblox.com/docs/production/publishing/publish-games-and-places", "https://create.roblox.com/docs/production/promotion/content-ratings"],
  },
  {
    slug: "crear-pase",
    title: "Crear un pase (Game Pass)",
    summary: "El pase debe ser tuyo, no de un grupo, y estar en una experiencia tuya.",
    topic: "robux",
    steps: [
      "Abre el Creator Hub → Creations y elige tu experiencia.",
      "Ve a Monetization → Passes y pulsa Create pass.",
      "Sube una imagen (hasta 512×512, en .jpg, .png o .bmp), ponle nombre y pulsa Create pass.",
      "Abre el pase y ve a Sales para ponerle precio y activar la venta (ver la guía de precio exacto).",
    ],
    body: [
      "Si el pase está en una experiencia de un grupo, los Robux van al grupo y no a ti: por eso no lo aceptamos.",
      "Para copiar el número del pase: en Passes, pasa el cursor sobre la imagen, pulsa ⋯ y elige Copy Asset ID. También puedes pegar el enlace roblox.com/game-pass/…",
    ],
    links: [{ href: "https://create.roblox.com/dashboard/creations", label: "Abrir Creations en el Creator Hub" }],
    verifyCta: true,
    sources: ["https://create.roblox.com/docs/production/monetization/passes"],
  },
  {
    slug: "precio-exacto",
    title: "Poner el precio exacto en Sales",
    summary: "El precio del pase debe coincidir con el que te mostramos, ni más ni menos.",
    topic: "robux",
    steps: [
      "Creator Hub → Creations → tu experiencia → Monetization → Passes.",
      "Abre el pase y entra a Sales.",
      "Activa la venta (Item for sale) y escribe el precio exacto que te indicamos. Guarda.",
      "Vuelve a Dussets y pulsa «Ya lo cambié, verificar».",
    ],
    body: [
      "Roblox entrega al creador el 70 % de lo que se paga por el pase y se queda con el 30 %. Por eso, para que recibas 20.000 Robux, el pase debe costar 28.572.",
      "Si Roblox todavía muestra el precio anterior, espera unos segundos y verifica de nuevo. No avanzamos hasta leer el precio correcto en Roblox.",
    ],
    links: [{ href: "https://create.roblox.com/dashboard/creations", label: "Abrir Creations en el Creator Hub" }],
    verifyCta: true,
    sources: ["https://create.roblox.com/docs/get-started/monetization"],
  },
  {
    slug: "precio-regional",
    title: "Precio regional (Managed Pricing)",
    summary: "Desactívalo en tu pase: si no, Roblox puede cobrar menos y recibirías menos Robux.",
    topic: "robux",
    steps: [
      "Creator Hub → Creations → tu experiencia → Monetization → Passes.",
      "Selecciona tu pase.",
      "Pulsa Disable Managed Pricing.",
    ],
    body: [
      "Roblox activa el precio regional (Managed Pricing) por defecto en todos los pases. Con él, el precio puede bajar hasta un 70 % según la región de quien compra, y tú recibirías menos Robux.",
      "Las consultas públicas de Roblox no muestran si está activado, así que no podemos verificarlo automáticamente: aparece como «no pudimos verificarlo». Lo comprobamos al comprar tu pase: si vemos otro precio, no compramos, tu pedido pasa a «requiere acción» y no te cobramos otra vez.",
    ],
    links: [{ href: "https://create.roblox.com/dashboard/creations", label: "Abrir Creations en el Creator Hub" }],
    verifyCta: true,
    sources: ["https://create.roblox.com/docs/production/monetization/regional-pricing"],
  },
  {
    slug: "volver-a-verificar",
    title: "Volver a verificar el pase",
    summary: "Cada verificación consulta Roblox de nuevo; un clic no basta para darla por buena.",
    topic: "robux",
    body: [
      "Cuando pulsas «Ya lo cambié, verificar», nuestro servidor vuelve a leer el pase en Roblox: dueño, que esté a la venta, tipo y precio.",
      "La verificación dura unos minutos. Si cambias la cantidad, el usuario o el pase, hay que verificar de nuevo. Antes de cobrarte y antes de entregar lo revisamos otra vez.",
    ],
    verifyCta: true,
  },
  {
    slug: "pago-y-entrega",
    title: "Pago y entrega no son lo mismo",
    summary: "Un pedido pagado puede estar aún en cola de entrega.",
    topic: "orders",
    body: [
      "Cada pedido muestra por separado el pago (pendiente, pagado, fallido, vencido, reembolsado) y la entrega de cada producto (en cola, en entrega, entregado, requiere acción).",
      "Si un pago está pendiente puedes retomarlo desde el pedido: no se crea otro pedido.",
      "Con Gamepass, «entregado» significa que compramos tu pase. Roblox puede mostrar esos Robux como pendientes unos días antes de que puedas gastarlos.",
    ],
    links: [{ href: "/cuenta/pedidos", label: "Ver mis pedidos" }],
  },
  {
    slug: "cuando-llega",
    title: "¿Cuándo llega mi pedido?",
    summary: "Depende del método. No prometemos plazos que Roblox no garantiza.",
    topic: "orders",
    body: [
      "Por Grupo: debes llevar 14 días en nuestro grupo antes de comprar. Cuando los cumples, enviamos los Robux al confirmar tu pago.",
      "Por Gamepass: compramos tu pase después de confirmar el pago. Roblox deja esos Robux como pendientes un tiempo antes de poder usarlos.",
      "Ítems de juegos: se entregan dentro del juego por una persona del equipo. Cada producto indica si necesitas estar conectado.",
    ],
  },
  {
    slug: "compra-por-grupo",
    title: "Comprar Robux por Grupo",
    summary: "Únete al grupo hoy y, cuando lleves 14 días dentro, ya puedes comprar.",
    topic: "robux",
    steps: [
      "Entra al grupo de Dussets en Roblox con la cuenta que va a recibir los Robux y pulsa Unirse.",
      "Espera 14 días sin salirte: Roblox no deja enviar Robux antes.",
      "Vuelve a la tienda, elige Grupo y escribe tu usuario. La tienda revisa sola si ya cumples.",
    ],
    links: [{ href: ROBLOX_GROUPS[0]!.url, label: "Abrir el grupo en Roblox" }, { href: "/robux?method=group", label: "Comprar por Grupo" }],
    body: ["¿Los necesitas ya? Elige Gamepass: no necesitas estar en ningún grupo.", "Si sales y vuelves a entrar, los 14 días empiezan otra vez.", "Si sales del grupo antes de la entrega, Roblox no permite enviarte los Robux y el pedido pasa a «requiere acción»."],
  },
  {
    slug: "entrega-en-juego",
    title: "Entrega de ítems dentro del juego",
    summary: "Cada juego tiene su propio procedimiento; lo verificamos producto por producto.",
    topic: "items",
    body: [
      "No todos los pases o ítems se pueden regalar: depende de lo que permita cada juego. «Precio verificado» significa que comparamos el precio con el oficial de Roblox. Los que dicen «Entrega por verificar» todavía no se pueden comprar. Si no podemos entregar uno, te devolvemos el dinero.",
      "Cuando toca entregar, te avisamos en tu panel. Si el producto requiere que estés conectado, el pedido lo indica.",
    ],
  },
  {
    slug: "reembolsos",
    title: "Reembolsos",
    summary: "Se pagan al mismo medio del pago original y revierten los beneficios del pedido.",
    topic: "orders",
    body: [
      "Si no podemos entregar, el pedido se reembolsa al medio de pago original. El cashback y la XP de ese pedido se revierten.",
      "Escribir al soporte o abrir una conversación no aprueba un reembolso por sí solo: lo revisa una persona con el historial del pedido.",
    ],
  },
  {
    slug: "seguridad",
    title: "Seguridad de tu cuenta",
    summary: "Solo pedimos tu usuario de Roblox.",
    topic: "safety",
    body: [
      "Nunca pedimos contraseña, códigos de verificación, cookies ni acceso a tu cuenta de Roblox.",
      "Dussets Store es una tienda independiente y no está afiliada ni respaldada por Roblox Corporation.",
    ],
  },
];

export function findArticle(slug: string) {
  return HELP_ARTICLES.find((a) => a.slug === slug) ?? null;
}

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "");

export function searchArticles(q: string, limit = 5): HelpArticle[] {
  const terms = norm(q).split(/[^a-z0-9]+/).filter((t) => t.length > 2);
  if (!terms.length) return [];
  return HELP_ARTICLES.map((a) => {
    const text = norm(`${a.title} ${a.summary} ${a.body.join(" ")} ${(a.steps ?? []).join(" ")}`);
    return { a, s: terms.reduce((n, t) => n + (text.includes(t) ? (norm(a.title).includes(t) ? 3 : 1) : 0), 0) };
  })
    .filter((x) => x.s > 0)
    .sort((x, y) => y.s - x.s)
    .slice(0, limit)
    .map((x) => x.a);
}
