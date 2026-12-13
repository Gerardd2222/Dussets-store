import type { CountryCode } from "@/server/domain/catalogSeed";

// Banderas simplificadas en SVG (colores funcionales, la única excepción al monocromo).
export function Flag({ code, size = 22 }: { code: CountryCode; size?: number }) {
  const common = { width: size, height: size, viewBox: "0 0 24 24", className: "flag", "aria-hidden": true } as const;
  switch (code) {
    case "CO":
      return (
        <svg {...common}>
          <rect width="24" height="12" fill="#FCD116" />
          <rect y="12" width="24" height="6" fill="#003893" />
          <rect y="18" width="24" height="6" fill="#CE1126" />
        </svg>
      );
    case "MX":
      return (
        <svg {...common}>
          <rect width="8" height="24" fill="#006847" />
          <rect x="8" width="8" height="24" fill="#fff" />
          <rect x="16" width="8" height="24" fill="#CE1126" />
          <circle cx="12" cy="12" r="2.2" fill="#8C5A2B" />
        </svg>
      );
    case "PE":
      return (
        <svg {...common}>
          <rect width="8" height="24" fill="#D91023" />
          <rect x="8" width="8" height="24" fill="#fff" />
          <rect x="16" width="8" height="24" fill="#D91023" />
        </svg>
      );
    case "AR":
      return (
        <svg {...common}>
          <rect width="24" height="8" fill="#74ACDF" />
          <rect y="8" width="24" height="8" fill="#fff" />
          <rect y="16" width="24" height="8" fill="#74ACDF" />
          <circle cx="12" cy="12" r="2.2" fill="#F6B40E" />
        </svg>
      );
    case "CL":
      return (
        <svg {...common}>
          <rect width="24" height="12" fill="#fff" />
          <rect y="12" width="24" height="12" fill="#D52B1E" />
          <rect width="10" height="12" fill="#0039A6" />
          <circle cx="5" cy="6" r="2" fill="#fff" />
        </svg>
      );
    case "BR":
      return (
        <svg {...common}>
          <rect width="24" height="24" fill="#009C3B" />
          <path d="M12 4 22 12 12 20 2 12Z" fill="#FFDF00" />
          <circle cx="12" cy="12" r="4.2" fill="#002776" />
        </svg>
      );
    default:
      return (
        <svg {...common} viewBox="0 0 24 24">
          <rect width="24" height="24" fill="#1e1e1e" />
          <circle cx="12" cy="12" r="7.5" fill="none" stroke="#bfc2c5" strokeWidth="1.4" />
          <path d="M4.5 12h15M12 4.5c2.4 2.2 2.4 12.8 0 15M12 4.5c-2.4 2.2-2.4 12.8 0 15" fill="none" stroke="#bfc2c5" strokeWidth="1.2" />
        </svg>
      );
  }
}
