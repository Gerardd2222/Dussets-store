import "server-only";

// Identidad del vendedor y responsable del tratamiento de datos (Ley 1581 de 2012 y Ley 1480 de 2011).
// Se configura en el servidor (.env.local); mientras falte, las páginas legales lo muestran como pendiente
// y el panel avisa.

export interface LegalInfo {
  name: string;
  id: string;
  city: string;
  address: string | null;
  email: string;
  phone: string | null;
  complete: boolean;
}

const PENDING = (what: string) => `[pendiente: ${what}]`;

export function legalInfo(): LegalInfo {
  const name = process.env.LEGAL_NAME?.trim();
  const id = process.env.LEGAL_ID?.trim();
  const email = process.env.LEGAL_EMAIL?.trim();
  const city = process.env.LEGAL_CITY?.trim();
  return {
    name: name || PENDING("nombre o razón social"),
    id: id || PENDING("cédula o NIT"),
    city: city || PENDING("ciudad"),
    address: process.env.LEGAL_ADDRESS?.trim() || null,
    email: email || PENDING("correo de contacto"),
    phone: process.env.LEGAL_PHONE?.trim() || null,
    complete: !!(name && id && email && city),
  };
}

export const LEGAL_UPDATED = "17 de diciembre de 2026";
