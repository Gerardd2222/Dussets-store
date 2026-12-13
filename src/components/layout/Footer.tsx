import Link from "next/link";
import { Brand } from "./Brand";
import { MotionToggle } from "@/components/motion/MotionToggle";

export function Footer({ supportHours }: { supportHours: string }) {
  const year = new Date().getFullYear();
  return (
    <footer className="footer">
      <div className="wrap">
        <div className="footer__top">
          <div>
            <Brand />
            <p className="footer__disclaimer">
              Tienda independiente de Robux. No está afiliada, asociada ni respaldada por Roblox Corporation.
              Roblox y Robux son marcas de Roblox Corporation.
            </p>
          </div>
          <div className="footer__cols">
            <div>
              <h3>Tienda</h3>
              <ul>
                <li><Link href="/robux">Comprar Robux</Link></li>
                <li><Link href="/juegos">Juegos</Link></li>
                <li><Link href="/juegos/blox-fruits">Blox Fruits</Link></li>
                <li><Link href="/#metodos">Grupo y Gamepass</Link></li>
                <li><Link href="/#pagos">Métodos de pago</Link></li>
              </ul>
            </div>
            <div>
              <h3>Tu cuenta</h3>
              <ul>
                <li><Link href="/cuenta/pedidos">Mis pedidos</Link></li>
                <li><Link href="/cuenta/billetera">Billetera</Link></li>
                <li><Link href="/ayuda">Centro de ayuda</Link></li>
                <li><Link href="/#actividad">Actividad</Link></li>
              </ul>
            </div>
            <div>
              <h3>Soporte</h3>
              <ul>
                <li><Link href="/terminos">Términos</Link></li>
                <li><Link href="/privacidad">Privacidad</Link></li>
              </ul>
              <p className="muted" style={{ fontSize: 14, marginTop: 8 }}>{supportHours}, hora de Colombia.</p>
              <MotionToggle />
            </div>
          </div>
        </div>
        <div className="footer__legal">
          <span>© {year} Dussets Store</span>
          <span>Los nombres y logos de medios de pago son marcas de sus dueños.</span>
        </div>
      </div>
    </footer>
  );
}
