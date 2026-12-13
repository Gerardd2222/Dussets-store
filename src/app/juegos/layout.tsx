import { GameSidebar } from "@/components/shop/GamePicker";

export default function GamesLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="shop-layout">
      <GameSidebar />
      <div className="shop-layout__main">{children}</div>
    </div>
  );
}
