"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { GameMosaic } from "@/components/ui/GameMosaic";
import { CheckCircle2, Radio } from "lucide-react";
import type { ActivityItem } from "@/server/services";
import { Flag } from "@/components/ui/Flag";
import { formatRobux } from "@/server/domain/money";
import { COUNTRY_NAME as COUNTRY, relativeTime as relative, useActivity } from "@/features/activity/useActivity";
import { RevealText, StaggerContainer } from "@/components/motion/Reveal";

/** Pedidos completados reales y anonimizados. Se actualiza cada 30 s mientras la pestaña está visible. */
export function RecentTransactions({ initial }: { initial: ActivityItem[] }) {
  const items = useActivity(initial);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  return (
    <section className="activity" id="actividad" aria-labelledby="actividad-title">
      <div className="wrap">
        <div className="section-head">
          <span className="eyebrow"><Radio size={14} aria-hidden="true" /> Se actualiza cada 30 segundos</span>
          <RevealText id="actividad-title">Actividad de la comunidad</RevealText>
          <p>Pedidos completados, sin nombres completos ni datos de pago.</p>
        </div>
        <StaggerContainer variant="clip">
        {items.length === 0 ? (
          <div className="empty empty--art">
            <GameMosaic className="mosaic--band" />
            <div className="empty__text">
              <h3>Aún no hay pedidos completados</h3>
              <p>
                Aquí aparecerán los pedidos que se completen, con el usuario abreviado, el producto y el país. No mostramos
                compras inventadas para aparentar movimiento.
              </p>
              <div className="btn-row">
                <Link href="/robux" className="btn btn--primary">Comprar Robux</Link>
                <Link href="/juegos" className="btn btn--secondary">Ver juegos</Link>
              </div>
            </div>
          </div>
        ) : (
          <ul className="feed">
            {items.map((it, i) => (
              <li key={`${it.user}-${it.at}-${i}`} className="feed__item">
                <span className="feed__img" aria-hidden="true">
                  {it.image ? <Image src={it.image} alt="" width={56} height={56} /> : <Image src="/img/pack-coin.webp" alt="" width={56} height={56} />}
                </span>
                <span className="feed__main">
                  <strong>{it.method === "item" ? `${it.amount > 1 ? `${it.amount} × ` : ""}${it.label}` : `${formatRobux(it.amount)} Robux`}</strong>
                  <span className="muted">
                    {it.game ? `${it.game} · ` : it.method === "group" ? "Por Grupo · " : it.method === "gamepass" ? "Por Gamepass · " : ""}
                    <span className="feed__user"><span className="avatar" aria-hidden="true">{it.user.slice(0, 2).toUpperCase()}</span>{it.user}</span>
                  </span>
                </span>
                <span className="feed__country"><Flag code={it.country} size={18} /> {COUNTRY[it.country]}</span>
                <span className="status status--ok"><CheckCircle2 size={14} aria-hidden="true" /> Completado</span>
                <span className="muted feed__when">{mounted ? relative(it.at) : ""}{it.demo && <span className="tag tag--demo">Demo</span>}</span>
              </li>
            ))}
          </ul>
        )}
        </StaggerContainer>
        {items.length > 0 && (
          <div className="btn-row" style={{ marginTop: 32 }}>
            <Link href="#paquetes" className="btn btn--secondary">Ver paquetes</Link>
          </div>
        )}
      </div>
    </section>
  );
}
