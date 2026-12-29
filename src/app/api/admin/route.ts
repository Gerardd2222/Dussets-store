import { NextResponse } from "next/server";
import { z } from "zod";
import {
  faqSchema,
  gameUpdateSchema,
  getAdminData,
  moderateReview,
  priceSchema,
  productUpdateSchema,
  ratesSchema,
  linkReviewToSale, reviewPurchaseSchema, reviewModerationSchema,
  rewardsSchema,
  settingsSchema,
  transferAccountsSchema,
  paymentSafetySchema,
  updatePaymentSafety,
  updateTransferAccounts,
  updateFaqs,
  updateGame,
  updateItemRate,
  updateProduct,
  updateRewards,
  updateSettings,
  upsertPrice,
} from "@/server/admin";
import { fulfillmentAction, fulfillmentActionSchema, refundOrder, refundSchema, reviewTransfer, transferReviewSchema } from "@/server/checkout";
import { agentReply } from "@/server/assistant";
import { currentAdmin, errorResponse, forbidden, isAdmin, sameOrigin } from "@/server/security";
import { verifyAdminCode } from "@/server/adminAuth";
import { alertAdmins } from "@/server/alerts";
import { addExternalSale, externalSaleSchema, removeExternalSale, saleSplitSchema, splitExternalSale } from "@/server/externalSales";
import { financeSchema, updateFinance } from "@/server/finance";
import { blockUserSchema, chargebackResultSchema, chargebackSchema, markChargeback, resolveChargeback, setUserBlocked } from "@/server/chargebacks";
import { crmNoteSchema, priorOrdersSchema, setPriorOrders, updateCustomerNote } from "@/server/crm";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await isAdmin())) return forbidden();
  return NextResponse.json(await getAdminData(), { headers: { "Cache-Control": "no-store" } });
}

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("fulfillment"), code: z.string(), lineId: z.string(), step: fulfillmentActionSchema.shape.action, note: fulfillmentActionSchema.shape.note }),
  z.object({ action: z.literal("refund"), code: z.string(), ...refundSchema.shape }),
  z.object({ action: z.literal("product"), product: productUpdateSchema }),
  z.object({ action: z.literal("game"), game: gameUpdateSchema }),
  z.object({ action: z.literal("rate"), rate: ratesSchema }),
  z.object({ action: z.literal("rewards"), rewards: rewardsSchema }),
  z.object({ action: z.literal("reply"), conversationId: z.string(), text: z.string().trim().min(2).max(1000) }),
  z.object({ action: z.literal("price"), price: priceSchema }),
  z.object({ action: z.literal("review"), id: z.string(), ...reviewModerationSchema.shape }),
  z.object({ action: z.literal("reviewPurchase"), id: z.string(), ...reviewPurchaseSchema.shape }),
  z.object({ action: z.literal("settings"), settings: settingsSchema }),
  z.object({ action: z.literal("faqs"), ...faqSchema.shape }),
  z.object({ action: z.literal("transfer"), ...transferReviewSchema.shape }),
  z.object({ action: z.literal("transferAccounts"), ...transferAccountsSchema.shape }),
  z.object({ action: z.literal("payments"), payments: paymentSafetySchema }),
  z.object({ action: z.literal("finance"), finance: financeSchema }),
  z.object({ action: z.literal("externalSale"), sale: externalSaleSchema }),
  z.object({ action: z.literal("externalSaleSplit"), id: z.string().max(60), split: saleSplitSchema }),
  z.object({ action: z.literal("externalSaleRemove"), id: z.string().max(60) }),
  z.object({ action: z.literal("crmNote"), ...crmNoteSchema.shape }),
  z.object({ action: z.literal("priorOrders"), ...priorOrdersSchema.shape }),
  z.object({ action: z.literal("chargeback"), ...chargebackSchema.shape }),
  z.object({ action: z.literal("chargebackResult"), ...chargebackResultSchema.shape }),
  z.object({ action: z.literal("blockUser"), ...blockUserSchema.shape }),
]);

/** Reembolsos, cuentas que reciben transferencias, tarifas, precios, beneficios y ajustes de pagos. */
const SENSITIVE = new Set(["refund", "transferAccounts", "rate", "price", "rewards", "settings", "payments"]);

export async function POST(req: Request) {
  const adm = (await sameOrigin()) ? await currentAdmin() : null;
  if (!adm) return forbidden();
  // Cada acción queda registrada con la cuenta que la hizo.
  const actor = adm.actor;
  try {
    const raw = (await req.json()) as Record<string, unknown>;
    // Acciones que mueven dinero o cambian a dónde llega: piden de nuevo el código de 6 dígitos.
    if (adm.userId && SENSITIVE.has(String(raw.action))) {
      const otp = typeof raw.otp === "string" ? raw.otp : "";
      if (!/^\d{6}$/.test(otp) || !(await verifyAdminCode(adm.userId, otp))) {
        return NextResponse.json({ error: "step_up", message: "Confirma con el código de tu app de autenticación." }, { status: 428 });
      }
    }
    const a = actionSchema.parse(raw);
    let result: unknown = null;
    switch (a.action) {
      case "fulfillment":
        result = await fulfillmentAction(actor, a.code, a.lineId, { action: a.step, note: a.note });
        break;
      case "refund":
        result = await refundOrder(actor, a.code, a.reason, new URL(req.url).origin);
        break;
      case "product":
        result = await updateProduct(a.product, actor);
        break;
      case "game":
        await updateGame(a.game, actor);
        break;
      case "rate":
        await updateItemRate(a.rate, actor);
        break;
      case "rewards":
        await updateRewards(a.rewards, actor);
        break;
      case "reply":
        await agentReply(actor, a.conversationId, a.text);
        break;
      case "price":
        await upsertPrice(a.price, actor);
        break;
      case "review":
        await moderateReview(a.id, a.status, actor);
        break;
      case "reviewPurchase":
        await linkReviewToSale(a.id, a.saleId, actor);
        break;
      case "settings":
        await updateSettings(a.settings, actor);
        break;
      case "faqs":
        await updateFaqs({ faqs: a.faqs }, actor);
        break;
      case "transfer":
        result = await reviewTransfer(actor, { ref: a.ref, decision: a.decision, reason: a.reason });
        break;
      case "payments":
        await updatePaymentSafety(a.payments, actor);
        break;
      case "transferAccounts":
        await updateTransferAccounts({ accounts: a.accounts, payHours: a.payHours }, actor);
        break;
      case "finance":
        await updateFinance(a.finance, actor);
        break;
      case "externalSale":
        result = await addExternalSale(a.sale, actor);
        break;
      case "externalSaleSplit":
        await splitExternalSale(a.id, a.split, actor);
        break;
      case "externalSaleRemove":
        await removeExternalSale(a.id, actor);
        break;
      case "chargeback":
        result = await markChargeback(actor, { code: a.code, note: a.note });
        break;
      case "chargebackResult":
        result = await resolveChargeback(actor, { code: a.code, result: a.result });
        break;
      case "blockUser":
        result = await setUserBlocked(actor, { userId: a.userId, blocked: a.blocked, reason: a.reason });
        break;
      case "priorOrders":
        await setPriorOrders({ userId: a.userId, count: a.count }, actor);
        break;
      case "crmNote":
        await updateCustomerNote({ userId: a.userId, note: a.note, tags: a.tags }, actor);
        break;
    }
    if (SENSITIVE.has(a.action)) await alertAdmins(`admin-action:${a.action}`, "Cambio sensible en el panel", [`Acción: ${a.action}`, `Hecha por: ${actor}`], { throttleMs: 0 });
    return NextResponse.json({ result, data: await getAdminData() });
  } catch (err) {
    return errorResponse(err);
  }
}
