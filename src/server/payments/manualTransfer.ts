import "server-only";
import type { AttemptRef, CreatePaymentInput, PaymentProvider, ProviderMethod } from "./provider.ts";
import type { CountryCode, PaymentMethodId } from "../domain/catalogSeed.ts";
import type { CurrencyCode } from "../domain/money.ts";
import { readDb, type TransferAccount } from "../store.ts";
import { commerceEnabled } from "../errors.ts";

// Pagos directos (sin pasarela), confirmados a mano:
// - «transferencia»: el cliente transfiere en COP a Nequi o Bancolombia y avisa con la referencia del banco.
// - «binance»: el cliente envía USDT por Binance Pay al Pay ID de Dussets y avisa con el ID de la orden.
// Nada se marca como pagado solo: una persona compara la referencia y el importe en su app y lo aprueba
// en /admin. No hay comisión. En la demostración las cuentas son de ejemplo y se avisa que no se envíe dinero.

export type ManualMethod = Extract<PaymentMethodId, "transferencia" | "binance">;

/** Las cuentas cuyo «Banco o app» dice Binance reciben USDT por Binance Pay; el resto, pesos colombianos. */
export const isBinanceAccount = (a: Pick<TransferAccount, "bank">) => /binance/i.test(a.bank);

export const DEMO_TRANSFER_ACCOUNTS: TransferAccount[] = [
  { bank: "Nequi", kind: "Celular", number: "300 000 0000", holder: "Cuenta de ejemplo" },
  { bank: "Bancolombia", kind: "Ahorros", number: "000-000000-00", holder: "Cuenta de ejemplo" },
  { bank: "Binance", kind: "Pay ID", number: "000000000", holder: "Cuenta de ejemplo" },
];

/** Cuentas que se muestran al cliente para ese método: las configuradas; en la demostración, las de ejemplo. */
export async function transferAccounts(method: ManualMethod = "transferencia"): Promise<{ accounts: TransferAccount[]; demo: boolean }> {
  const db = await readDb();
  const demo = !commerceEnabled();
  const all = demo ? DEMO_TRANSFER_ACCOUNTS : (db.settings.manualTransfer?.accounts ?? []);
  const accounts = all.filter((a) => (method === "binance" ? isBinanceAccount(a) : !isBinanceAccount(a)));
  return { accounts, demo };
}

export const manualTransferProvider: PaymentProvider = {
  id: "manual",
  live: true,
  methods: ["transferencia", "binance"],
  configured: () => true,
  // No hay credenciales: en la demostración se ofrece con cuentas de ejemplo y pedidos de prueba.
  chargesRealMoney: () => commerceEnabled(),

  async listMethods({ country, currency }: { country: CountryCode; currency: CurrencyCode; amountMinor: number }): Promise<ProviderMethod[]> {
    const out: ProviderMethod[] = [];
    if (country === "CO" && currency === "COP") {
      const { accounts } = await transferAccounts("transferencia");
      const name = "Transferencia directa · Nequi o Bancolombia, sin comisión";
      out.push(accounts.length ? { method: "transferencia", name, available: true } : { method: "transferencia", name, available: false, reason: "Aún no hay cuentas configuradas" });
    }
    if (currency === "USDT") {
      const { accounts } = await transferAccounts("binance");
      const name = "Binance Pay · USDT, sin comisión";
      out.push(accounts.length ? { method: "binance", name, available: true } : { method: "binance", name, available: false, reason: "Aún no hay un Pay ID configurado" });
    }
    return out;
  },

  async quoteFees() {
    return { feeMinor: 0 };
  },

  async createPayment(input: CreatePaymentInput) {
    const ref = `tr_${input.attemptId.replace(/^pa_/, "")}`;
    return { providerRef: ref, redirectUrl: `/pago/transferencia/${ref}` };
  },

  // No hay avisos de una pasarela: la confirmación la hace una persona en /admin.
  async handleWebhook() {
    return null;
  },

  // El dinero se devuelve a mano (transferencia de vuelta). Se registra como hecho al pedirlo desde /admin.
  async refund(attempt: AttemptRef) {
    return { refundId: `manual_${attempt.providerRef}_${Date.now()}`, status: "succeeded" as const };
  },
};
