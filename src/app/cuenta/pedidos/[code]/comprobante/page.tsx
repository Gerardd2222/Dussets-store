import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { pageUser } from "@/server/auth";
import { orderFile } from "@/server/chargebacks";
import { Receipt } from "@/components/account/Receipt";
import { PrintButton } from "@/components/account/PrintButton";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Comprobante de compra", robots: { index: false, follow: false } };

export default async function ReceiptPage(props: PageProps<"/cuenta/pedidos/[code]/comprobante">) {
  const u = await pageUser();
  const file = await orderFile((await props.params).code);
  if (!file || file.order.userId !== u.id) notFound();
  return (
    <div className="cdoc-page">
      <div className="btn-row cdoc-page__bar">
        <Link href={`/cuenta/pedidos/${file.order.code}`} className="btn btn--secondary btn--sm">Volver al pedido</Link>
        <PrintButton label="Guardar en PDF o imprimir" />
      </div>
      <Receipt file={file} />
    </div>
  );
}
