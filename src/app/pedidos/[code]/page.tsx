import { redirect } from "next/navigation";

export default async function OldOrder(props: PageProps<"/pedidos/[code]">) {
  redirect(`/cuenta/pedidos/${(await props.params).code}`);
}
