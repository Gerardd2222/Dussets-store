import "server-only";
import { promises as fs } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { audit, mutateDb, readDb, type Db } from "./store.ts";
import { DomainError } from "./errors.ts";

// Fotos de la entrega: las sube el equipo desde la cola y las ve el dueño del pedido cuando queda entregado.
// Se guardan junto a la base (.data/evidence), así entran en la copia de seguridad diaria.

export const MAX_PHOTOS = 6;
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
const ID = /^[0-9a-f-]{36}$/;

const dir = () => path.join(path.dirname(path.resolve(/*turbopackIgnore: true*/ process.cwd(), process.env.DATA_FILE ?? ".data/db.json")), "evidence");
const fileOf = (id: string) => path.join(dir(), `${id}.webp`);

function findLine(db: Db, code: string, lineId: string) {
  const o = db.orders.find((x) => x.code === code);
  const l = o?.lines.find((x) => x.id === lineId);
  if (!o || !l) throw new DomainError("not_found", "Pedido no encontrado.", 404);
  return { o, l };
}

function assertCanAdd(db: Db, code: string, lineId: string) {
  const { o, l } = findLine(db, code, lineId);
  if (o.payment !== "paid" || l.fulfillment === "cancelled") throw new DomainError("payment", "Solo se agregan fotos a un pedido pagado y sin cancelar.", 409);
  if ((l.photos?.length ?? 0) >= MAX_PHOTOS) throw new DomainError("photos", `Máximo ${MAX_PHOTOS} fotos por producto.`, 409);
  return l;
}

/** Vuelve a codificar la imagen: descarta archivos que no lo son y borra los metadatos (ubicación, dispositivo). */
async function toWebp(input: Buffer): Promise<Buffer> {
  try {
    const img = sharp(input, { limitInputPixels: 50_000_000 });
    const { format } = await img.metadata();
    if (!format || !["jpeg", "png", "webp"].includes(format)) throw new Error("formato");
    return await img.rotate().resize({ width: 1800, height: 1800, fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
  } catch {
    throw new DomainError("photo", "Esa imagen no se puede leer. Usa JPG, PNG o WebP.", 422);
  }
}

export async function addPhoto(actor: string, code: string, lineId: string, input: Buffer) {
  assertCanAdd(await readDb(), code, lineId);
  const webp = await toWebp(input);
  const id = crypto.randomUUID();
  await fs.mkdir(dir(), { recursive: true });
  await fs.writeFile(fileOf(id), webp, { mode: 0o600 });
  try {
    await mutateDb((db) => {
      const l = assertCanAdd(db, code, lineId);
      (l.photos ??= []).push({ id, at: new Date().toISOString() });
      audit(db, actor, "evidence.add", `${code}/${lineId}`);
    });
  } catch (err) {
    await fs.rm(fileOf(id), { force: true });
    throw err;
  }
}

export async function removePhoto(actor: string, code: string, lineId: string, id: string) {
  await mutateDb((db) => {
    const { l } = findLine(db, code, lineId);
    if (!l.photos?.some((p) => p.id === id)) throw new DomainError("not_found", "Foto no encontrada.", 404);
    l.photos = l.photos.filter((p) => p.id !== id);
    audit(db, actor, "evidence.remove", `${code}/${lineId}`);
  });
  await fs.rm(fileOf(id), { force: true });
}

/** La foto, o null. El cliente solo ve las de su propio pedido y cuando ese producto ya está entregado. */
export async function readPhoto(viewer: { admin: boolean; userId: string | null }, code: string, id: string): Promise<Buffer | null> {
  if (!ID.test(id)) return null;
  const db = await readDb();
  const o = db.orders.find((x) => x.code === code.toUpperCase());
  const l = o?.lines.find((x) => x.photos?.some((p) => p.id === id));
  if (!o || !l) return null;
  if (!viewer.admin && (!viewer.userId || o.userId !== viewer.userId || l.fulfillment !== "delivered")) return null;
  return fs.readFile(fileOf(id)).catch(() => null);
}
