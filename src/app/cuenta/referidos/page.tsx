import type { Metadata } from "next";
import { pageUser } from "@/server/auth";
import { ReferralPanel } from "@/components/account/ReferralPanel";

export const metadata: Metadata = { title: "Referidos", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function Page() {
  await pageUser("/cuenta/referidos");
  return <ReferralPanel />;
}
