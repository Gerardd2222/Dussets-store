/**
 * Destino interno seguro para después de entrar. Solo rutas propias ("/cuenta", "/checkout?x=1"):
 * nunca "//dominio", "/\\dominio", "https://…", "javascript:" ni espacios (evita redirecciones abiertas).
 */
export function safeNextPath(next: string | null | undefined, fallback = "/cuenta"): string {
  if (!next || next.length > 512) return fallback;
  return /^\/(?![/\\])[^\s\\]*$/.test(next) ? next : fallback;
}
