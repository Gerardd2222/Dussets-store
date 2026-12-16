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
  reviewModerationSchema,
  rewardsSchema,
  settingsSchema,
  transferAccountsSchema,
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
  z.object({ action: z.literal("settings"), settings: settingsSchema }),
  z.object({ action: z.literal("faqs"), ...faqSchema.shape }),
  z.object({ action: z.literal("transfer"), ...transferReviewSchema.shape }),
  z.object({ action: z.literal("transferAccounts"), ...transferAccountsSchema.shape }),
]);

export async function POST(req: Request) {
  const adm = (await sameOrigin()) ? await currentAdmin() : null;
  if (!adm) return forbidden();
  // Cada acción queda registrada con la cuenta que la hizo.
  const actor = adm.actor;
  try {
    const a = actionSchema.parse(await req.json());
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
      case "settings":
        await updateSettings(a.settings, actor);
        break;
      case "faqs":
        await updateFaqs({ faqs: a.faqs }, actor);
        break;
      case "transfer":
        result = await reviewTransfer(actor, { ref: a.ref, decision: a.decision, reason: a.reason });
        break;
      case "transferAccounts":
        await updateTransferAccounts({ accounts: a.accounts, payHours: a.payHours }, actor);
        break;
    }
    return NextResponse.json({ result, data: await getAdminData() });
  } catch (err) {
    return errorResponse(err);
  }
}
