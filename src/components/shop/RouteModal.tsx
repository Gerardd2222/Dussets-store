"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Dialog } from "@/components/ui/Dialog";

/** Modal ligado a una ruta: cerrar (botón, Escape o fondo) equivale a "Atrás" en el navegador. */
export function RouteModal({ label, children }: { label: string; children: React.ReactNode }) {
  const router = useRouter();
  const [open, setOpen] = useState(true);
  return (
    <Dialog
      open={open}
      label={label}
      wide
      className="dlg__panel--product"
      onClose={() => {
        setOpen(false);
        router.back();
      }}
    >
      {children}
    </Dialog>
  );
}
