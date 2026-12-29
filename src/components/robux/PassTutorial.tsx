"use client";

// Tutorial del Gamepass durante la compra: un paso a la vez y solo los que le faltan a la persona.
// La tienda ya leyó en Roblox si tiene un juego público y un pase; aquí se pregunta solo lo que Roblox no muestra.
import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Copy, ExternalLink, Gamepad2, Loader2, Monitor, MousePointer2, PlayCircle, RefreshCw, Ticket } from "lucide-react";
import { Dialog } from "@/components/ui/Dialog";
import { Robux } from "@/components/ui/RobuxIcon";
import { formatRobux } from "@/server/domain/money";
import { GAME_PROBLEMS, type PassProblem } from "@/server/domain/passRules";
import type { PassCandidate } from "@/server/robux";

const HUB = "https://create.roblox.com/dashboard/creations";
/** Videos de Dussets por paso. */
const VIDEO_PUBLIC = "https://www.youtube.com/watch?v=Wc2J0EUHfVA";
const VIDEO: Partial<Record<StepId, string>> = { cuestionario: VIDEO_PUBLIC, publico: VIDEO_PUBLIC, pase: "https://www.youtube.com/watch?v=qAwBFVAjqDc" };

type StepId = "mirar" | "juego" | "cuestionario" | "pase" | "precio" | "regional" | "publico";
type Have = "nada" | "juego" | "pase";
// El orden de los videos de Dussets: cuestionario, pase, precio y al final abrir el juego a mayores de 16.
const PATH: Record<Have, StepId[]> = {
  nada: ["mirar", "juego", "cuestionario", "pase", "precio", "regional", "publico"],
  juego: ["cuestionario", "pase", "precio", "regional", "publico"],
  pase: ["cuestionario", "precio", "regional", "publico"],
};
export interface PassScan { passes: PassCandidate[]; experiences: number }
/** Qué abrir primero: el juego (público, cuestionario) cuando el pase ya está bien. */
export type TutorialFocus = "juego" | null;

const isGame = (p: PassProblem) => GAME_PROBLEMS.includes(p);

/** Dibujo sencillo de la pantalla de Roblox con el lugar que hay que tocar resaltado. En español y, en gris, como sale en inglés. */
function Shot({ path, en, rows, hot }: { path: string; en: string; rows: Array<{ label: string; en?: string; value?: React.ReactNode; on?: boolean }>; hot: number }) {
  return (
    <figure className="tut__shot" role="img" aria-label={`Ejemplo: ${path}, toca ${rows[hot]!.label}${rows[hot]!.en ? ` (${rows[hot]!.en})` : ""}`}>
      <div aria-hidden="true">
        <p className="tut__path">{path}<small lang="en">{en}</small></p>
        {rows.map((r, i) => (
          <p key={r.label} className={`tut__row ${i === hot ? "is-hot" : ""}`}>
            <span>{r.label}{r.en && <small lang="en">{r.en}</small>}</span>
            {r.on != null ? <i className={`tut__sw ${r.on ? "is-on" : ""}`} /> : r.value != null ? <b>{r.value}</b> : null}
            {i === hot && <MousePointer2 size={18} className="tut__hand" />}
          </p>
        ))}
      </div>
    </figure>
  );
}

export function PassTutorial({ focus, open, onClose, username, required, scan, rescan, verify, checking }: {
  focus: TutorialFocus;
  open: boolean;
  onClose: () => void;
  username: string;
  required: number;
  scan: PassScan;
  /** Vuelve a leer Roblox. null si falló. */
  rescan: () => Promise<PassScan | null>;
  verify: (p: PassCandidate) => Promise<string | null>;
  checking: boolean;
}) {
  const closest = [...scan.passes].filter((p) => p.priceInRobux != null).sort((a, b) => Math.abs(a.priceInRobux! - required) - Math.abs(b.priceInRobux! - required))[0] ?? scan.passes[0];
  const [steps, setSteps] = useState<StepId[] | null>(null);
  const [i, setI] = useState(0);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Al abrir: si Roblox ya muestra un pase o un juego público, se empieza por lo que falta.
  useEffect(() => {
    if (!open) return;
    setMsg(null);
    setI(0);
    setSteps(focus === "juego" || scan.passes.some((p) => p.problems.some(isGame)) ? ["cuestionario", "publico"] : scan.passes.length ? ["precio", "regional"] : scan.experiences > 0 ? ["pase", "precio", "regional"] : null);
    // Solo al abrir: cada paso vuelve a leer Roblox y no debe reiniciar el recorrido.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const step = steps?.[i];
  const last = !!steps && i === steps.length - 1;

  const next = async () => {
    if (!step) return;
    setMsg(null);
    // Mientras el juego no sea público, Roblox no deja leer nada desde fuera: esos pasos se comprueban al final.
    if (!last && (step !== "pase" || (!scan.experiences && !scan.passes.length))) return setI(i + 1);
    setBusy(true);
    const s = await rescan();
    setBusy(false);
    if (!s) return setMsg("Roblox no respondió. Espera unos segundos y toca otra vez.");
    if (step === "pase") {
      if (s.passes.length) return setI(i + 1);
      return setMsg("Todavía no vemos tu pase. Revisa que lo creaste en tu juego, no en el de un grupo, y toca otra vez en unos segundos.");
    }
    const good = s.passes.find((p) => p.problems.length === 0);
    if (good) {
      setBusy(true);
      const bad = await verify(good);
      setBusy(false);
      return bad ? setMsg(bad) : undefined;
    }
    const near = s.passes.filter((p) => p.priceInRobux != null).sort((a, b) => Math.abs(a.priceInRobux! - required) - Math.abs(b.priceInRobux! - required))[0];
    const game = s.passes.find((p) => p.priceInRobux === required && p.problems.some(isGame));
    setMsg(game ? game.problemText.at(-1)!
      : near
      ? near.priceInRobux === required ? `«${near.name}»: ${near.problemText[0]}` : `«${near.name}» vale ${formatRobux(near.priceInRobux!)} y debe valer ${formatRobux(required)}. Roblox puede tardar unos segundos en mostrar el cambio.`
      : s.passes.length ? "Tu pase aún no está a la venta. Activa «Artículo a la venta» (Item for Sale), pon el precio y guarda." : s.experiences > 0 ? "Tu juego ya se ve, pero no encontramos tu pase. Revisa que lo creaste en ese mismo juego." : `Roblox todavía no muestra un juego público de @${username}. Revisa que respondiste el cuestionario, que «Amigos» (Friends) quedó apagado y que guardaste. Puede tardar un minuto.`);
  };

  const copy = () => navigator.clipboard?.writeText(String(required)).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }).catch(() => {});
  const openHub = (href: string, label: string) => <a href={href} target="_blank" rel="noopener noreferrer" className="btn btn--secondary btn--sm"><ExternalLink size={14} aria-hidden="true" /> {label}</a>;

  const VIEW: Record<StepId, { title: string; text: React.ReactNode; shot: React.ReactNode; action: React.ReactNode; note?: React.ReactNode }> = {
    mirar: {
      title: "Mira si ya tienes un juego",
      text: <>Muchas cuentas ya tienen uno sin saberlo. Abre Creator Hub y entra a <strong>Creaciones</strong>: puede llamarse <strong>{username}&apos;s Place</strong>.</>,
      shot: <Shot path="Creator Hub › Creaciones" en="Creator Hub › Creations" rows={[{ label: `${username}'s Place` }]} hot={0} />,
      action: openHub(HUB, "Abrir Creator Hub"),
      note: <>Entra con la cuenta @{username}. Si ya tienes uno, no necesitas computador para crear otro.</>,
    },
    juego: {
      title: "Crea un juego vacío",
      text: <>Abre Roblox Studio, elige <strong>Baseplate</strong> y guárdalo en Roblox con <strong>Archivo → Publicar</strong>. Ponle cualquier nombre.</>,
      shot: <Shot path="Roblox Studio › Archivo" en="Roblox Studio › File" rows={[{ label: "Nuevo", en: "New" }, { label: "Publicar", en: "Publish" }, { label: "Publicar como", en: "Publish As" }]} hot={1} />,
      action: openHub("https://create.roblox.com/", "Abrir Roblox Studio"),
      note: <><Monitor size={15} aria-hidden="true" /> Roblox Studio solo funciona en computador. No tienes que construir nada.</>,
    },
    cuestionario: {
      title: "Responde el cuestionario",
      text: <>En Creator Hub abre tu juego → <strong>Ajustes de publicación → Clasificaciones de contenido</strong> y toca <strong>Obtener clasificación</strong>. Sin esto, Roblox no te deja abrirlo al público.</>,
      shot: <Shot path="Tu juego › Ajustes de publicación" en="Publish settings" rows={[{ label: "Detalles del juego", en: "Game details" }, { label: "Clasificaciones de contenido", en: "Content ratings › Get a rating" }, { label: "Administrar audiencia", en: "Manage Audience" }]} hot={1} />,
      action: openHub(HUB, "Abrir Creator Hub"),
      note: <>Responde según lo que tiene tu juego. Si está vacío, no tiene contenido restringido por edad. ¿Ya lo respondiste al publicar? Sigue al otro paso.</>,
    },
    publico: {
      title: "Ábrelo a mayores de 16",
      text: <>En tu juego entra a <strong>Ajustes de publicación → Administrar audiencia → Administrar acceso</strong>. En la pestaña <strong>Público</strong> deja <strong>Amigos</strong> apagado y guarda.</>,
      shot: <Shot path="Administrar acceso › Público" en="Manage Audience › Manage access › Public" rows={[{ label: "Amigos", en: "Friends", on: false }, { label: "Guardar cambios", en: "Save Changes" }]} hot={0} />,
      action: openHub(HUB, "Abrir Creator Hub"),
      note: <>Con 16+ basta: no pagues los 1.000 Robux que Roblox ofrece para «todas las edades». Puede pedirte comprobar tu edad y que la cuenta tenga 2 días; hazlo solo dentro de Roblox.</>,
    },
    pase: {
      title: "Crea el pase",
      text: <>En tu juego entra a <strong>Monetización → Pases</strong>, toca <strong>Crear pase</strong>, ponle una imagen y un nombre, y créalo.</>,
      shot: <Shot path="Tu juego › Monetización" en="Monetization" rows={[{ label: "Productos de desarrollador", en: "Developer Products" }, { label: "Pases", en: "Passes" }, { label: "Crear pase", en: "Create pass" }]} hot={2} />,
      action: openHub(HUB, "Abrir Creator Hub"),
      note: <><Ticket size={15} aria-hidden="true" /> Un pase es un artículo de tu juego. Nosotros lo compramos y así Roblox te da los Robux. Sirve cualquier imagen.</>,
    },
    precio: {
      title: closest ? `Cambia el precio de «${closest.name}»` : "Ponle el precio exacto",
      text: <>Abre tu pase → <strong>Ventas</strong>, activa <strong>Artículo a la venta</strong>, escribe este precio y guarda.</>,
      shot: <Shot path="Tu pase › Ventas" en="Sales" rows={[{ label: "Artículo a la venta", en: "Item for Sale", on: true }, { label: "Precio en Robux", en: "Price in Robux", value: formatRobux(required) }, { label: "Guardar cambios", en: "Save Changes" }]} hot={1} />,
      action: openHub(closest?.salesUrl ?? HUB, closest ? "Editar en Roblox" : "Abrir Creator Hub"),
    },
    regional: {
      title: "Apaga el precio regional",
      text: <>En el mismo pase desactiva <strong>Precios gestionados</strong> (también sale como «Precios regionales»). Si queda encendido, Roblox cambia el precio según el país.</>,
      shot: <Shot path="Tu pase › Ventas" en="Sales" rows={[{ label: "Precio en Robux", en: "Price in Robux", value: formatRobux(required) }, { label: "Precios gestionados", en: "Managed Pricing", on: false }]} hot={1} />,
      action: openHub(closest?.salesUrl ?? HUB, closest ? "Editar en Roblox" : "Abrir Creator Hub"),
    },
  };
  const v = step ? VIEW[step] : null;

  return (
    <Dialog open={open} onClose={onClose} label="Cómo preparar tu pase" variant="sheet" className="tut">
      <header className="tut__head">
        <p className="tut__count">{steps ? `Paso ${i + 1} de ${steps.length}` : "Preparemos tu pase"}</p>
        <div className="tut__bar" role="progressbar" aria-valuemin={0} aria-valuemax={steps?.length ?? 1} aria-valuenow={steps ? i + 1 : 0} aria-label="Avance del tutorial">
          {(steps ?? PATH.nada).map((s, k) => <i key={s} className={steps && k <= i ? "is-on" : ""} />)}
        </div>
      </header>

      {!v ? (
        <div className="tut__body">
          <h2>¿Qué tienes ya en Roblox?</h2>
          <p className="muted">No vemos un juego público de @{username}; puede que lo tengas en privado. Elige y te mostramos solo lo que te falta.</p>
          <div className="tut__opts">
            {([["nada", "No tengo nada o no sé", "Miramos juntos si ya tienes un juego", Gamepad2], ["juego", "Tengo un juego, sin pase", "Cuestionario, pase, precio y público", Gamepad2], ["pase", "Ya tengo un pase", "Revisamos el precio y abrimos tu juego", Ticket]] as const).map(([k, t, d, Icon]) => (
              <button key={k} type="button" onClick={() => { setSteps(PATH[k]); setI(0); }}>
                <Icon size={20} aria-hidden="true" /><span><strong>{t}</strong><small>{d}</small></span><ArrowRight size={16} aria-hidden="true" />
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="tut__body" key={step} aria-live="polite">
          <h2>{v.title}</h2>
          <p>{v.text}</p>
          {(step === "precio" || step === "regional") && (
            <div className="tut__price">
              <span>Tiene que valer <strong><Robux amount={required} size={20} /></strong></span>
              <button type="button" className="btn btn--secondary btn--sm" onClick={copy}>{copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />} {copied ? "Copiado" : "Copiar"}</button>
            </div>
          )}
          {v.shot}
          <p className="tut__lang">¿Tu Roblox está en inglés? Busca el nombre pequeño de abajo.</p>
          <div className="tut__links">
            {v.action}
            {step && VIDEO[step] && <a href={VIDEO[step]} target="_blank" rel="noopener noreferrer" className="btn btn--secondary btn--sm"><PlayCircle size={14} aria-hidden="true" /> Ver en video</a>}
          </div>
          {v.note && <p className="tut__note">{v.note}</p>}
        </div>
      )}

      <footer className="tut__foot">
        {msg && (
          <div className="tut__msg" role="alert">
            <p>{msg}</p>
            {!last && <button type="button" className="link-btn" onClick={() => { setMsg(null); setI(i + 1); }}>Seguir de todos modos</button>}
          </div>
        )}
        {step === "mirar" ? (
          <>
            <button type="button" className="btn btn--primary btn--block" onClick={() => { setSteps(PATH.juego); setI(0); }}>Sí, ya tengo uno <ArrowRight size={16} aria-hidden="true" /></button>
            <div className="tut__nav">
              <button type="button" className="btn btn--secondary" onClick={() => setSteps(null)}><ArrowLeft size={16} aria-hidden="true" /> Atrás</button>
              <button type="button" className="btn btn--secondary" onClick={() => setI(i + 1)}>No tengo ninguno</button>
            </div>
          </>
        ) : v && (
          <div className="tut__nav">
            <button type="button" className="btn btn--secondary" aria-label="Atrás" onClick={() => { setMsg(null); if (i > 0) setI(i - 1); else if (!scan.passes.length && !scan.experiences) setSteps(null); else onClose(); }}><ArrowLeft size={16} aria-hidden="true" /> Atrás</button>
            <button type="button" className="btn btn--primary" disabled={busy || checking} onClick={next}>
              {busy || checking ? <><Loader2 size={16} className="spin" aria-hidden="true" /> Revisando en Roblox…</> : last ? <><RefreshCw size={16} aria-hidden="true" /> Verificar mi pase</> : <>Ya lo hice <ArrowRight size={16} aria-hidden="true" /></>}
            </button>
          </div>
        )}
        <button type="button" className="link-btn" onClick={onClose}>Ya sé cómo hacerlo</button>
      </footer>
    </Dialog>
  );
}
