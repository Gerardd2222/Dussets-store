import { notFound } from "next/navigation";
import { getProduct } from "@/server/catalog";
import { requestCurrency } from "@/server/prefs";
import { ProductDetail } from "@/components/shop/ProductDetail";
import { RouteModal } from "@/components/shop/RouteModal";

export const dynamic = "force-dynamic";

// Ficha abierta desde el catálogo: se muestra como modal y conserva el catálogo debajo (posición y filtros).
export default async function ProductModal(props: PageProps<"/juegos/[slug]/[product]">) {
  const { slug, product } = await props.params;
  const currency = await requestCurrency();
  const data = await getProduct(slug, product, currency);
  if (!data) notFound();
  return (
    <RouteModal label={data.product.name}>
      <ProductDetail data={data} currency={currency} inModal />
    </RouteModal>
  );
}
