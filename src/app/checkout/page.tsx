import type { Metadata } from "next";
import { CheckoutFlow } from "@/components/checkout/CheckoutFlow";

export const metadata: Metadata = { title: "Pagar", robots: { index: false } };

export default function CheckoutPage() {
  return (
    <div className="page">
      <div className="wrap">
        <header className="page__head">
          <h1>Pagar</h1>
        </header>
        <CheckoutFlow />
      </div>
    </div>
  );
}
