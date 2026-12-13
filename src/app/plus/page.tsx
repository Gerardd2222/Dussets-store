import type { Metadata } from "next";
import { Suspense } from "react";
import { PlusPage } from "@/components/plus/PlusPage";

export const metadata: Metadata = { title: "Dussets Plus", description: "Membresía de Dussets: más cashback, cupón de bienvenida y prioridad en entregas. Primer mes a 8.000 COP." };

export default function Page() {
  return (
    <div className="page">
      <div className="wrap">
        <Suspense>
          <PlusPage />
        </Suspense>
      </div>
    </div>
  );
}
