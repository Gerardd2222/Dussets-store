import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isAdmin } from "@/server/security";
import { orderFile } from "@/server/chargebacks";
import { Receipt } from "@/components/account/Receipt";
import { PrintButton } from "@/components/account/PrintButton";

export const dynamic = "force-dynamic";

export async function generateMetadata(props: PageProps<"/admin/pruebas/[code]">): Promise<Metadata> {
  // El navegador propone el título como nombre del PDF.
  return { title: `Pruebas ${(await props.params).code}`, robots: { index: false, follow: false } };
}

export default async function EvidencePage(props: PageProps<"/admin/pruebas/[code]">) {
  // Sin sesión del panel responde igual que un pedido inexistente.
  if (!(await isAdmin())) notFound();
  const file = await orderFile((await props.params).code);
  if (!file) notFound();
  return (
    <div className="page">
      <div className="wrap cdoc-page">
        <div className="btn-row cdoc-page__bar">
          <PrintButton label="Descargar pruebas (PDF)" />
          <span className="muted">En la ventana que se abre, elige «Guardar como PDF».</span>
        </div>
        <Receipt file={file} evidence />
      </div>
    </div>
  );
}
