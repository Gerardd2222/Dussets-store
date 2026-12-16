import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { pageUser } from "@/server/auth";
import { transferForUser } from "@/server/checkout";
import { transferAccounts } from "@/server/payments/manualTransfer";
import { TransferPayment } from "@/components/checkout/TransferPayment";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Transferencia directa", robots: { index: false } };

export default async function TransferPage(props: { params: Promise<{ ref: string }> }) {
  const { ref } = await props.params;
  const user = await pageUser(`/pago/transferencia/${ref}`);
  const t = await transferForUser(user.id, ref);
  if (!t) notFound();
  const { accounts, demo } = await transferAccounts();
  return (
    <div className="page narrow">
      <TransferPayment transfer={t} accounts={accounts} demoAccounts={demo} />
    </div>
  );
}
