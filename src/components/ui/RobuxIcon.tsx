import { formatRobux } from "@/server/domain/money";

/** Moneda de Robux: octágono con un cuadrado hueco. Hereda el color del texto. */
export function RobuxIcon({ size = 16, className = "", title }: { size?: number; className?: string; title?: string }) {
  return (
    <svg className={`rbx-icon ${className}`} width={size} height={size} viewBox="0 0 24 24" role={title ? "img" : undefined} aria-hidden={title ? undefined : true} aria-label={title}>
      <path
        fillRule="evenodd"
        fill="currentColor"
        d="M8.2 1.5h7.6c.5 0 1 .2 1.4.6l5.3 5.3c.4.4.6.9.6 1.4v7.6c0 .5-.2 1-.6 1.4l-5.3 5.3c-.4.4-.9.6-1.4.6H8.2c-.5 0-1-.2-1.4-.6l-5.3-5.3c-.4-.4-.6-.9-.6-1.4V8.8c0-.5.2-1 .6-1.4l5.3-5.3c.4-.4.9-.6 1.4-.6Zm.6 3.1-4.2 4.2v6.4l4.2 4.2h6.4l4.2-4.2V8.8l-4.2-4.2H8.8ZM9 9h6v6H9V9Z"
      />
    </svg>
  );
}

/** Cantidad de Robux con su ícono: "⬣ 1.429". */
export function Robux({ amount, size = 15, className = "" }: { amount: number | null | undefined; size?: number; className?: string }) {
  if (amount == null) return <span className={className}>—</span>;
  return (
    <span className={`rbx ${className}`}>
      <RobuxIcon size={size} />
      <span>{formatRobux(amount)}</span>
      <span className="visually-hidden"> Robux</span>
    </span>
  );
}
