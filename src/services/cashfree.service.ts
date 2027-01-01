import axios, { type AxiosRequestConfig } from "axios";
import crypto from "crypto";

interface CreateOrderInput {
  orderId: string;
  amount: number;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  userId: string;
}

interface RefundPaymentInput {
  orderId: string;
  refundId: string;
  amount: number;
  reason: string;
}

type CashfreeErrorResponse = {
  message?: string;
  code?: string;
  type?: string;
};

export interface CashfreePaymentAttempt {
  cf_payment_id: string | number;
  order_id: string;
  payment_status: string;
  payment_amount: number;
  payment_currency?: string;
  payment_group?: string;
  payment_time?: string;
  payment_completion_time?: string;
  is_captured?: boolean;
}

export class CashfreeService {
  static async listOrderPayments(orderId: string): Promise<CashfreePaymentAttempt[]> {
    try {
      const { data } = await axios.get<CashfreePaymentAttempt[]>(
        `${this.baseUrl}/orders/${encodeURIComponent(this.validateOrderId(orderId))}/payments`,
        this.getRequestConfig(),
      );
      if (!Array.isArray(data)) throw new Error("Invalid provider payment list");
      return data;
    } catch (error) {
      throw this.getProviderError(error, "Failed to fetch payments");
    }
  }

  static async listOrderRefunds(orderId: string): Promise<
    Array<{
      order_id: string;
      cf_payment_id?: string | number;
      cf_refund_id?: string | number;
      refund_currency: string;
      refund_amount: number;
      refund_status: string;
    }>
  > {
    try {
      const { data } = await axios.get(
        `${this.baseUrl}/orders/${encodeURIComponent(this.validateOrderId(orderId))}/refunds`,
        this.getRequestConfig(),
      );
      if (!Array.isArray(data)) throw new Error("Invalid provider refund list");
      return data;
    } catch (error) {
      throw this.getProviderError(error, "Failed to fetch refunds");
    }
  }

  static async getSuccessfulPaymentForOrder(
    orderId: string,
  ): Promise<CashfreePaymentAttempt | null> {
    const normalizedOrderId = this.validateOrderId(orderId);

    try {
      const response = await axios.get<CashfreePaymentAttempt[]>(
        `${this.baseUrl}/orders/${encodeURIComponent(normalizedOrderId)}/payments`,
        this.getRequestConfig(),
      );
      if (!Array.isArray(response.data)) throw new Error("Invalid Cashfree payment list response");
      const payments = response.data;
      const successfulPayments = payments.filter((payment) => payment.payment_status === "SUCCESS");

      if (successfulPayments.length === 0) {
        return null;
      }

      // Normally an order should have one successful payment. Selecting the latest makes the recovery flow deterministic if Cashfree returns multiple attempts.
      successfulPayments.sort((a, b) => {
        const captureOrder = Number(b.is_captured !== false) - Number(a.is_captured !== false);
        if (captureOrder) return captureOrder;
        const aTime = new Date(a.payment_completion_time ?? a.payment_time ?? 0).getTime();
        const bTime = new Date(b.payment_completion_time ?? b.payment_time ?? 0).getTime();
        return bTime - aTime;
      });

      return successfulPayments[0] ?? null;
    } catch (error: unknown) {
      throw this.getProviderError(error, "Failed to fetch Cashfree payment details");
    }
  }

  private static readonly baseUrl =
    process.env.CASHFREE_ENV === "PROD"
      ? "https://api.cashfree.com/pg"
      : "https://sandbox.cashfree.com/pg";

  // Keep the version configurable so an API upgrade does not require a code change.
  private static readonly apiVersion = process.env.CASHFREE_API_VERSION ?? "2025-01-01";

  private static async wait(milliseconds: number): Promise<void> {
    await new Promise<void>((resolve) => setTimeout(resolve, milliseconds));
  }

  private static getCredentials(): { clientId: string; clientSecret: string } {
    const clientId = process.env.CASHFREE_APP_ID?.trim();
    const clientSecret = process.env.CASHFREE_SECRET_KEY?.trim();
    if (!clientId || !clientSecret) {
      throw new Error("Cashfree credentials are not configured");
    }

    return { clientId, clientSecret };
  }

  private static getRequestConfig(includeContentType = false): AxiosRequestConfig {
    const { clientId, clientSecret } = this.getCredentials();

    return {
      timeout: 15_000,
      headers: {
        ...(includeContentType ? { "Content-Type": "application/json" } : {}),
        "x-client-id": clientId,
        "x-client-secret": clientSecret,
        "x-api-version": this.apiVersion,
        "x-request-id": crypto.randomUUID(),
      },
    };
  }

  private static validateIdentifier(fieldName: string, value: string): string {
    const normalized = value.trim();
    if (!normalized) {
      throw new Error(`${fieldName} is required`);
    }
    return normalized;
  }

  private static validateOrderId(orderId: string): string {
    const normalized = this.validateIdentifier("orderId", orderId);

    if (normalized.length < 3 || normalized.length > 45 || !/^[A-Za-z0-9_-]+$/.test(normalized)) {
      throw new Error(
        "orderId must be 3 to 45 characters and contain only letters, numbers, underscores or hyphens",
      );
    }

    return normalized;
  }

  private static validateAmount(fieldName: string, value: number): number {
    if (typeof value !== "number" || !Number.isFinite(value) || value < 1) {
      throw new Error(`${fieldName} must be a valid number greater than or equal to 1`);
    }

    const rounded = Math.round((value + Number.EPSILON) * 100) / 100;
    if (Math.abs(value - rounded) > 1e-9) {
      throw new Error(`${fieldName} may contain at most two decimal places`);
    }
    return rounded;
  }

  private static getReturnUrl(orderId: string): string {
    const configuredUrl = process.env.CASHFREE_RETURN_URL?.trim();

    if (!configuredUrl) {
      throw new Error("CASHFREE_RETURN_URL is not configured");
    }

    let url: URL;

    try {
      url = new URL(configuredUrl);
    } catch {
      throw new Error("CASHFREE_RETURN_URL must be a valid absolute URL");
    }

    if (process.env.CASHFREE_ENV === "PROD" && url.protocol !== "https:") {
      throw new Error("CASHFREE_RETURN_URL must use HTTPS in production");
    }

    url.searchParams.set("order_id", orderId);
    return url.toString();
  }

  private static getNotifyUrl(): string | undefined {
    const configuredUrl = process.env.CASHFREE_WEBHOOK_URL?.trim();

    if (!configuredUrl) {
      return undefined;
    }

    let url: URL;

    try {
      url = new URL(configuredUrl);
    } catch {
      throw new Error("CASHFREE_WEBHOOK_URL must be a valid absolute URL");
    }

    if (process.env.CASHFREE_ENV === "PROD" && url.protocol !== "https:") {
      throw new Error("CASHFREE_WEBHOOK_URL must use HTTPS in production");
    }
    return url.toString();
  }

  private static getProviderError(error: unknown, fallback: string): Error {
    if (axios.isAxiosError<CashfreeErrorResponse>(error)) {
      const providerMessage = error.response?.data?.message;

      const wrappedError = new Error(providerMessage || fallback) as Error & {
        statusCode?: number;
        providerCode?: string;
      };
      wrappedError.statusCode = error.response?.status ?? 502;
      if (error.response?.data?.code) {
        wrappedError.providerCode = error.response.data.code;
      }
      return wrappedError;
    }

    if (error instanceof Error) {
      return error;
    }
    return new Error(fallback);
  }

  static async createOrder(input: CreateOrderInput) {
    const orderId = this.validateOrderId(input.orderId);
    const amount = this.validateAmount("amount", input.amount);
    const customerId = this.validateIdentifier("userId", input.userId);
    const customerName = this.validateIdentifier("customerName", input.customerName);
    const customerPhone = this.validateIdentifier("customerPhone", input.customerPhone);
    const customerEmail = input.customerEmail.trim();
    const returnUrl = this.getReturnUrl(orderId);
    const notifyUrl = this.getNotifyUrl();
    const orderMeta: { return_url: string; notify_url?: string } = { return_url: returnUrl };

    if (notifyUrl) {
      orderMeta.notify_url = notifyUrl;
    }

    const payload = {
      order_id: orderId,
      order_amount: amount,
      order_currency: "INR",
      order_expiry_time: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
      customer_details: {
        customer_id: customerId,
        customer_name: customerName,
        customer_phone: customerPhone,
        ...(customerEmail ? { customer_email: customerEmail } : {}),
      },
      order_meta: orderMeta,
    };

    try {
      const response = await axios.post(
        `${this.baseUrl}/orders`,
        payload,
        this.getRequestConfig(true),
      );
      return response.data;
    } catch (error: unknown) {
      if (axios.isAxiosError<CashfreeErrorResponse>(error)) {
        const status = error.response?.status;
        const providerCode = error.response?.data?.code;
        const providerMessage = error.response?.data?.message;
        const requestId = error.response?.headers?.["x-request-id"];
        console.error("Cashfree create-order failed", {
          status,
          providerCode,
          providerMessage,
          requestId,
          orderId,
        });

        const ambiguousFailure =
          status === 500 || status === 502 || status === 503 || status === 504;
        const duplicateOrder =
          providerCode === "order_already_exists" ||
          providerMessage?.toLowerCase().includes("same id is already present");
        if (ambiguousFailure || duplicateOrder) {
          let recoveryError: unknown;

          for (let attempt = 1; attempt <= 3; attempt += 1) {
            try {
              const existingOrder = await this.getOrder(orderId);

              if (existingOrder?.order_id === orderId && existingOrder?.payment_session_id) {
                return existingOrder;
              }
            } catch (error: unknown) {
              recoveryError = error;
            }

            if (attempt < 3) {
              await this.wait(500);
            }
          }

          console.error("Cashfree order recovery failed", {
            orderId,
            message: recoveryError instanceof Error ? recoveryError.message : "Unknown error",
          });
        }
      }

      throw this.getProviderError(error, "Failed to create Cashfree order");
    }
  }

  static async getOrder(orderId: string) {
    const normalizedOrderId = this.validateOrderId(orderId);

    try {
      const response = await axios.get(
        `${this.baseUrl}/orders/${encodeURIComponent(normalizedOrderId)}`,
        this.getRequestConfig(),
      );
      return response.data;
    } catch (error: unknown) {
      throw this.getProviderError(error, "Failed to fetch Cashfree order");
    }
  }

  static verifyWebhookSignature(
    rawBody: string | Buffer,
    signature: string,
    timestamp: string,
  ): boolean {
    const { clientSecret } = this.getCredentials();
    const normalizedTimestamp = timestamp.trim();
    const normalizedSignature = signature.trim();

    if (!normalizedTimestamp || !/^\d+$/.test(normalizedTimestamp) || !normalizedSignature) {
      return false;
    }

    const rawPayload = Buffer.isBuffer(rawBody) ? rawBody.toString("utf8") : rawBody;

    const computedSignature = crypto
      .createHmac("sha256", clientSecret)
      .update(normalizedTimestamp + rawPayload, "utf8")
      .digest();
    let receivedSignature: Buffer;

    try {
      receivedSignature = Buffer.from(normalizedSignature, "base64");
    } catch {
      return false;
    }

    if (receivedSignature.length === 0 || computedSignature.length !== receivedSignature.length) {
      return false;
    }
    return crypto.timingSafeEqual(computedSignature, receivedSignature);
  }

  static async refundPayment(input: RefundPaymentInput) {
    const orderId = this.validateOrderId(input.orderId);
    const refundId = this.validateIdentifier("refundId", input.refundId);
    const amount = this.validateAmount("refund amount", input.amount);
    const reason = this.validateIdentifier("refund reason", input.reason);
    const payload = { refund_amount: amount, refund_id: refundId, refund_note: reason };

    try {
      const response = await axios.post(
        `${this.baseUrl}/orders/${encodeURIComponent(orderId)}/refunds`,
        payload,
        this.getRequestConfig(true),
      );
      return response.data;
    } catch (error: unknown) {
      throw this.getProviderError(error, "Failed to process refund");
    }
  }

  static async terminateOrder(orderId: string) {
    const normalizedOrderId = this.validateOrderId(orderId);

    try {
      const response = await axios.patch(
        `${this.baseUrl}/orders/${encodeURIComponent(normalizedOrderId)}`,
        {
          order_status: "TERMINATED",
        },
        this.getRequestConfig(true),
      );

      return response.data;
    } catch (error: unknown) {
      throw this.getProviderError(error, "Failed to terminate Cashfree order");
    }
  }
}
