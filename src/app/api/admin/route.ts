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
import { errorResponse, forbidden, isAdmin, sameOrigin } from "@/server/security";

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
  if (!(await sameOrigin()) || !(await isAdmin())) return forbidden();
  try {
    const a = actionSchema.parse(await req.json());
    let result: unknown = null;
    switch (a.action) {
      case "fulfillment":
        result = await fulfillmentAction("admin", a.code, a.lineId, { action: a.step, note: a.note });
        break;
      case "refund":
        result = await refundOrder("admin", a.code, a.reason, new URL(req.url).origin);
        break;
      case "product":
        result = await updateProduct(a.product, "admin");
        break;
      case "game":
        await updateGame(a.game, "admin");
        break;
      case "rate":
        await updateItemRate(a.rate, "admin");
        break;
      case "rewards":
        await updateRewards(a.rewards, "admin");
        break;
      case "reply":
        await agentReply("admin", a.conversationId, a.text);
        break;
      case "price":
        await upsertPrice(a.price, "admin");
        break;
      case "review":
        await moderateReview(a.id, a.status, "admin");
        break;
      case "settings":
        await updateSettings(a.settings, "admin");
        break;
      case "faqs":
        await updateFaqs({ faqs: a.faqs }, "admin");
        break;
      case "transfer":
        result = await reviewTransfer("admin", { ref: a.ref, decision: a.decision, reason: a.reason });
        break;
      case "transferAccounts":
        await updateTransferAccounts({ accounts: a.accounts, payHours: a.payHours }, "admin");
        break;
    }
    return NextResponse.json({ result, data: await getAdminData() });
  } catch (err) {
    return errorResponse(err);
  }
}
