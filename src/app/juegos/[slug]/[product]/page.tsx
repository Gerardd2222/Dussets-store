import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getProduct } from "@/server/catalog";
import { requestCurrency } from "@/server/prefs";
import { ProductDetail } from "@/components/shop/ProductDetail";

export const dynamic = "force-dynamic";

export async function generateMetadata(props: PageProps<"/juegos/[slug]/[product]">): Promise<Metadata> {
  const { slug, product } = await props.params;
  const d = await getProduct(slug, product, "COP");
  return d ? { title: `${d.product.name} · ${d.game.name}`, description: `${d.product.name} de ${d.game.name}: precio en tu moneda, entrega dentro del juego y sin contraseña.` } : {};
}

// Ficha con URL propia: funciona por enlace directo y al recargar.
export default async function ProductPage(props: PageProps<"/juegos/[slug]/[product]">) {
  const { slug, product } = await props.params;
  const currency = await requestCurrency();
  const data = await getProduct(slug, product, currency);
  if (!data) notFound();
  return (
    <div className="shop-page">
      <ProductDetail data={data} currency={currency} />
    </div>
  );
}
