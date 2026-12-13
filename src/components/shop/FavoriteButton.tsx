"use client";

import { useEffect } from "react";
import { Star } from "lucide-react";
import { useStore } from "@/features/store/StoreProvider";

export function FavoriteButton({ slug, name }: { slug: string; name: string }) {
  const { favorites, toggleFavorite, rememberGame } = useStore();
  useEffect(() => rememberGame(slug), [slug, rememberGame]);
  const on = favorites.includes(slug);
  return (
    <button type="button" className={`fav-btn ${on ? "is-on" : ""}`} aria-pressed={on} aria-label={on ? `Quitar ${name} de favoritos` : `Añadir ${name} a favoritos`} onClick={() => toggleFavorite(slug)}>
      <Star size={18} aria-hidden="true" />
    </button>
  );
}
