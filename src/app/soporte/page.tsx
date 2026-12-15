import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, BookOpen, Headphones, Package, ShieldCheck, Clock, Hash } from "lucide-react";
import { readDb } from "@/server/store";
import { DiscordIcon, OpenSupportChat } from "@/components/account/SupportButtons";

export const metadata: Metadata = { title: "Soporte", description: "Habla con una persona del equipo de Dussets Store, únete a nuestro Discord o revisa las guías." };
export const dynamic = "force-dynamic";

export default async function SupportPage() {
  const db = await readDb();
  const hours = db.settings.supportHours;
  const always = /24 horas/i.test(hours);
  const discord = db.settings.community.discordUrl;
  return (
    <div className="page">
      <div className="wrap sup">
        <header className="sup__hero">
          <span className="sup__live"><span aria-hidden="true" /> {always ? "Soporte activo 24/7" : hours}</span>
          <h1>¿Cómo te ayudamos?</h1>
          <p className="muted">Personas reales del equipo de Dussets, {always ? "a cualquier hora y todos los días" : hours.toLowerCase()}. Escoge el canal que prefieras.</p>
        </header>

        <div className="sup__grid">
          <OpenSupportChat className="sup-card sup-card--main">
            <span className="sup-card__ic"><Headphones size={24} aria-hidden="true" /></span>
            <strong>Chat con una persona</strong>
            <span className="muted">Lo más rápido para pedidos y pagos. Tu conversación queda guardada en tu cuenta.</span>
            <span className="sup-card__cta">Abrir chat <ArrowRight size={16} aria-hidden="true" /></span>
          </OpenSupportChat>
          {discord && (
            <a href={discord} target="_blank" rel="noopener noreferrer" className="sup-card sup-card--discord">
              <span className="sup-card__ic"><DiscordIcon size={24} /></span>
              <strong>Discord de Dussets</strong>
              <span className="muted">Comunidad, sorteos, novedades y un canal de ayuda con el equipo.</span>
              <span className="sup-card__cta">Unirme <ArrowRight size={16} aria-hidden="true" /></span>
            </a>
          )}
          <Link href="/ayuda" className="sup-card">
            <span className="sup-card__ic"><BookOpen size={24} aria-hidden="true" /></span>
            <strong>Centro de ayuda</strong>
            <span className="muted">Guías paso a paso: crear el pase, precio exacto, grupo y entregas.</span>
            <span className="sup-card__cta">Ver guías <ArrowRight size={16} aria-hidden="true" /></span>
          </Link>
          <Link href="/cuenta/pedidos" className="sup-card">
            <span className="sup-card__ic"><Package size={24} aria-hidden="true" /></span>
            <strong>Mis pedidos</strong>
            <span className="muted">El estado real de cada pago y cada entrega, sin tener que preguntar.</span>
            <span className="sup-card__cta">Ver pedidos <ArrowRight size={16} aria-hidden="true" /></span>
          </Link>
        </div>

        <section className="sup__tips" aria-labelledby="sup-tips">
          <h2 id="sup-tips">Para que te ayudemos más rápido</h2>
          <ul>
            <li><Hash size={18} aria-hidden="true" /><span>Ten a mano el <strong>código del pedido</strong> (DS-…). Lo ves en Mis pedidos.</span></li>
            <li><Clock size={18} aria-hidden="true" /><span>Si pagaste hace poco, espera unos minutos: el pago puede tardar en confirmarse.</span></li>
            <li><ShieldCheck size={18} aria-hidden="true" /><span><strong>Nunca</strong> te pediremos tu contraseña, códigos ni cookies de Roblox, ni por chat ni por Discord.</span></li>
          </ul>
        </section>
      </div>
    </div>
  );
}
