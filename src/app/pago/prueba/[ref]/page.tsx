import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { testProvider } from "@/server/payments/testProvider";
import { commerceEnabled } from "@/server/errors";
import { TestPayment } from "@/components/checkout/TestPayment";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Pago de prueba", robots: { index: false } };

// Hace de página del proveedor de pagos en modo de prueba. No existe con comercio real.
export default async function TestPaymentPage(props: PageProps<"/pago/prueba/[ref]">) {
  if (commerceEnabled()) notFound();
  const { ref } = await props.params;
  const p = await testProvider.sandbox(ref);
  if (!p) notFound();
  return (
    <div className="page narrow">
      <TestPayment payment={{ ref: p.ref, orderCode: p.orderCode, amountMinor: p.amountMinor, currency: p.currency, method: p.method, status: p.status, expiresAt: p.expiresAt }} />
    </div>
  );
}
