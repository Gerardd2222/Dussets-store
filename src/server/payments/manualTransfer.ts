import "server-only";
import type { AttemptRef, CreatePaymentInput, PaymentProvider, ProviderMethod } from "./provider.ts";
import type { CountryCode } from "../domain/catalogSeed.ts";
import type { CurrencyCode } from "../domain/money.ts";
import { readDb, type TransferAccount } from "../store.ts";
import { commerceEnabled } from "../errors.ts";

// Transferencia directa (sin pasarela): el cliente transfiere a las cuentas de Dussets y avisa con la
// referencia del banco. Nada se marca como pagado solo: una persona compara la referencia y el importe en
// su app (Nequi o Bancolombia) y lo aprueba en /admin. No hay comisión.
// En la demostración las cuentas son de ejemplo y se avisa que no se envíe dinero.

export const DEMO_TRANSFER_ACCOUNTS: TransferAccount[] = [
  { bank: "Nequi", kind: "Celular", number: "300 000 0000", holder: "Cuenta de ejemplo" },
  { bank: "Bancolombia", kind: "Ahorros", number: "000-000000-00", holder: "Cuenta de ejemplo" },
];

/** Cuentas que se muestran al cliente: las configuradas; en la demostración, las de ejemplo. */
export async function transferAccounts(): Promise<{ accounts: TransferAccount[]; demo: boolean }> {
  const db = await readDb();
  const real = db.settings.manualTransfer?.accounts ?? [];
  if (commerceEnabled()) return { accounts: real, demo: false };
  return { accounts: DEMO_TRANSFER_ACCOUNTS, demo: true };
}

export const manualTransferProvider: PaymentProvider = {
  id: "manual",
  live: true,
  methods: ["transferencia"],
  configured: () => true,
  // No hay credenciales: en la demostración se ofrece con cuentas de ejemplo y pedidos de prueba.
  chargesRealMoney: () => commerceEnabled(),

  async listMethods({ country, currency }: { country: CountryCode; currency: CurrencyCode; amountMinor: number }): Promise<ProviderMethod[]> {
    if (country !== "CO" || currency !== "COP") return [];
    const { accounts } = await transferAccounts();
    const name = "Transferencia directa · Nequi o Bancolombia, sin comisión";
    if (!accounts.length) return [{ method: "transferencia", name, available: false, reason: "Aún no hay cuentas configuradas" }];
    return [{ method: "transferencia", name, available: true }];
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
