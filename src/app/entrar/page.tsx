import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginForm } from "@/components/account/LoginForm";

export const metadata: Metadata = { title: "Entrar", robots: { index: false } };

export default function LoginPage() {
  return (
    <div className="page narrow">
      <Suspense>
        <LoginForm />
      </Suspense>
    </div>
  );
}
