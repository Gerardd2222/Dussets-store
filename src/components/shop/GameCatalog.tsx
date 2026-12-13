"use client";

import { useMemo, useState, useEffect, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Search, Flame, Sparkles, ArrowDownUp } from "lucide-react";
import type { PublicProduct } from "@/server/catalog";
import { ProductCard } from "./ProductCard";
import type { CurrencyCode } from "@/server/domain/money";

type Sort = "relevancia" | "precio-asc" | "precio-desc" | "nombre";

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "");

export function GameCatalog({ products, categories, currency }: { products: PublicProduct[]; categories: Array<{ id: string; label: string; count: number }>; currency: CurrencyCode }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [, startTransition] = useTransition();
  const cat = params.get("cat") ?? "todos";
  const sort = (params.get("orden") as Sort) ?? "relevancia";
  const [q, setQ] = useState(params.get("q") ?? "");

  const bestSellers = products.filter((p) => p.sold > 0).sort((a, b) => b.sold - a.sold);
  const featured = products.filter((p) => p.featured && p.state === "available");

  const setParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(params.toString());
    if (value === null || value === "" || (key === "cat" && value === "todos") || (key === "orden" && value === "relevancia")) next.delete(key);
    else next.set(key, value);
    const qs = next.toString();
    startTransition(() => router.replace(`${pathname}${qs ? `?${qs}` : ""}`, { scroll: false }));
  };

  // La búsqueda escribe en la URL con una pausa corta, para que "Atrás" desde una ficha la conserve.
  useEffect(() => {
    const t = window.setTimeout(() => {
      if ((params.get("q") ?? "") !== q.trim()) setParam("q", q.trim() || null);
    }, 250);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const filtered = useMemo(() => {
    let list = cat === "mas-vendidos" ? bestSellers : cat === "todos" ? products : products.filter((p) => p.category === cat);
    const term = norm(q.trim());
    if (term) list = list.filter((p) => norm(`${p.name} ${p.categoryLabel}`).includes(term));
    const byPrice = (a: PublicProduct, b: PublicProduct, dir: 1 | -1) => {
      if (a.priceMinor == null) return 1;
      if (b.priceMinor == null) return -1;
      return (a.priceMinor - b.priceMinor) * dir;
    };
    const sorted = [...list];
    if (sort === "precio-asc") sorted.sort((a, b) => byPrice(a, b, 1));
    else if (sort === "precio-desc") sorted.sort((a, b) => byPrice(a, b, -1));
    else if (sort === "nombre") sorted.sort((a, b) => a.name.localeCompare(b.name, "es"));
    else sorted.sort((a, b) => Number(b.state === "available") - Number(a.state === "available") || b.sold - a.sold);
    return sorted;
  }, [products, bestSellers, cat, q, sort]);

  const tabs = [
    { id: "todos", label: "Todos", count: products.length },
    ...(bestSellers.length ? [{ id: "mas-vendidos", label: "Más vendidos", count: bestSellers.length }] : []),
    ...categories,
  ];
  const grouped = cat === "todos" && !q.trim() && sort === "relevancia";

  return (
    <div className="gcat">
      <div className="gcat__bar">
        <label className="field-search">
          <Search size={17} aria-hidden="true" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar en este juego" aria-label="Buscar en este juego" />
        </label>
        <label className="sort">
          <ArrowDownUp size={15} aria-hidden="true" />
          <span className="visually-hidden">Ordenar</span>
          <select value={sort} onChange={(e) => setParam("orden", e.target.value)} aria-label="Ordenar productos">
            <option value="relevancia">Relevancia</option>
            <option value="precio-asc">Precio: menor a mayor</option>
            <option value="precio-desc">Precio: mayor a menor</option>
            <option value="nombre">Nombre</option>
          </select>
        </label>
      </div>
      <div className="ftabs" role="tablist" aria-label="Categorías">
        {tabs.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={cat === t.id} className="ftab" onClick={() => setParam("cat", t.id)}>
            {t.id === "mas-vendidos" && <Flame size={14} aria-hidden="true" />}
            {t.label} <span className="ftab__n">{t.count}</span>
          </button>
        ))}
      </div>

      {grouped ? (
        <>
          {featured.length > 0 && (
            <section className="gsec">
              <h2><Sparkles size={16} aria-hidden="true" /> Selección Dussets <span className="ftab__n">{featured.length}</span></h2>
              <div className="pgrid">{featured.map((p, i) => <ProductCard key={p.key} product={p} currency={currency} priority={i < 4} />)}</div>
            </section>
          )}
          {categories.map((c) => (
            <section className="gsec" key={c.id}>
              <h2>{c.label} <span className="ftab__n">{c.count}</span></h2>
              <div className="pgrid">
                {products.filter((p) => p.category === c.id).sort((a, b) => Number(b.state === "available") - Number(a.state === "available")).map((p) => <ProductCard key={p.key} product={p} currency={currency} />)}
              </div>
            </section>
          ))}
        </>
      ) : (
        <section className="gsec" aria-live="polite">
          <h2 className="visually-hidden">Resultados</h2>
          <p className="gsec__count muted">{filtered.length} {filtered.length === 1 ? "producto" : "productos"}</p>
          {filtered.length ? (
            <div className="pgrid">{filtered.map((p, i) => <ProductCard key={p.key} product={p} currency={currency} priority={i < 4} />)}</div>
          ) : (
            <div className="empty-state">
              <strong>No encontramos productos con ese filtro.</strong>
              <p className="muted">Prueba otra palabra o mira todas las categorías.</p>
              <button type="button" className="btn btn--secondary" onClick={() => { setQ(""); setParam("cat", null); }}>Ver todo</button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
