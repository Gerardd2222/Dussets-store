export class DomainError extends Error {
  constructor(
    public code: string,
    message: string,
    public status = 400,
    public extra?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export const commerceEnabled = (): boolean => process.env.COMMERCE_ENABLED === "true";
