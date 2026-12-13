import { redirect } from "next/navigation";
import { currentUser } from "@/server/auth";
import { AccountNav } from "@/components/account/AccountNav";

export const dynamic = "force-dynamic";

export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  const u = await currentUser();
  if (!u) redirect("/entrar?next=/cuenta");
  return (
    <div className="page">
      <div className="wrap account">
        <AccountNav email={u.email} username={u.username ?? null} />
        <div className="account__main">{children}</div>
      </div>
    </div>
  );
}
