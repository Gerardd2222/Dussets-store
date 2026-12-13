import type { Metadata } from "next";
import { Suspense } from "react";
import { RobuxFlow } from "@/components/robux/RobuxFlow";

export const metadata: Metadata = { title: "Comprar Robux", description: "Calcula tus Robux por cantidad o presupuesto. Por Gamepass verificamos tu pase antes de que pagues." };

export default function RobuxPage() {
  return (
    <div className="page">
      <div className="wrap">
        <Suspense>
          <RobuxFlow />
        </Suspense>
      </div>
    </div>
  );
}
