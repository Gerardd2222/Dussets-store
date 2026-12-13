import { notFound } from "next/navigation";
import { pageUser } from "@/server/auth";
import { getOrderForUser } from "@/server/checkout";
import { OrderDetail } from "@/components/account/OrderDetail";

export const dynamic = "force-dynamic";

export default async function OrderPage(props: PageProps<"/cuenta/pedidos/[code]">) {
  const u = await pageUser();
  const o = await getOrderForUser(u.id, (await props.params).code);
  // Un pedido de otra cuenta responde igual que uno inexistente.
  if (!o) notFound();
  return <OrderDetail order={o} />;
}
