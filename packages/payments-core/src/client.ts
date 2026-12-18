/**
 * Headless Nexus payments client.
 *
 * Wraps the marketplace/credits commands behind a small, typed surface so a
 * "pay / buy" button does not need to know command names or envelope shapes.
 * The `send` function is the caller's transport: `NexusClient.send`, the
 * portal's `executeCommand`, or a test double.
 */

import type {
  NexusCheckoutQuote,
  NexusCreditTopUpInput,
  NexusOffer,
  NexusPaymentSend,
  NexusPurchaseInput,
  NexusPurchaseResult,
} from './types.js';

const OFFER_LIST = 'anx.marketplace.offer.list';
const OFFER_GET = 'anx.marketplace.offer.get';
const CHECKOUT_QUOTE = 'anx.marketplace.checkout.quote';
const PURCHASE = 'anx.marketplace.subscription.purchase';
const CONFIRM = 'anx.subscription.process-payment';
const CREDIT_TOPUP = 'anx.subscription.credits.topup';
const CREDIT_BALANCE = 'anx.subscription.credits.balance.get';
const SUBSCRIPTION_LIST = 'anx.marketplace.subscription.list';

export class NexusPaymentsError extends Error {
  readonly code: string;
  readonly httpStatus: number;
  /** Present when the command needs SCA (202); retry after `verify-2fa`. */
  readonly authRequestId?: string;

  constructor(message: string, code: string, httpStatus: number, authRequestId?: string) {
    super(message);
    this.name = 'NexusPaymentsError';
    this.code = code;
    this.httpStatus = httpStatus;
    this.authRequestId = authRequestId;
  }
}

/**
 * Accepts either a raw command response (`{ responseCode, responseObject }`,
 * what the portal's `executeCommand` returns) or a `NexusClient` `SendResult`
 * (`{ ok, kind, data }`).
 */
function unwrap<T>(row: any): T {
  if (row && typeof row === 'object' && 'ok' in row) {
    if (row.ok) return (row.data ?? row.response?.responseObject) as T;
    if (row.kind === 'sca_required') {
      throw new NexusPaymentsError(
        'Strong customer authentication is required for this payment.',
        'SCA_REQUIRED',
        202,
        row.authRequestId ?? undefined,
      );
    }
    const err = row.error || {};
    throw new NexusPaymentsError(
      err.message || 'Payment request failed',
      err.code || 'PAYMENT_FAILED',
      row.response?.responseCode ?? (row.kind === 'rate_limited' ? 429 : 400),
    );
  }
  if (row && typeof row === 'object' && 'responseCode' in row) {
    if (row.responseCode === 200) return (row.responseObject ?? row.data) as T;
    if (row.responseCode === 202) {
      const authRequestId =
        row.responseObject?.authRequestId ?? row.errorObjects?.[0]?.details?.authRequestId;
      throw new NexusPaymentsError(
        'Strong customer authentication is required for this payment.',
        'SCA_REQUIRED',
        202,
        authRequestId,
      );
    }
    const err = row.errorObjects?.[0] || {};
    throw new NexusPaymentsError(
      err.message || 'Payment request failed',
      err.code || 'PAYMENT_FAILED',
      row.responseCode,
      err.details?.authRequestId,
    );
  }
  return row as T;
}

export interface NexusPaymentsClient {
  /** Public catalog (or the reseller's own offers when scoped). */
  listOffers(params?: Record<string, unknown>): Promise<NexusOffer[]>;
  getOffer(offerId: string): Promise<NexusOffer>;
  /** Price an offer for a buyer (VAT split, waiver wording, publishable key). */
  quote(params: {
    offerId: string;
    subscriberType: string;
    subscriberId: string;
    creditPreferences?: { minBalanceMinor?: number; autoTopUpMinor?: number };
  }): Promise<NexusCheckoutQuote>;
  /**
   * Start a purchase. On the Stripe rail the result carries `clientSecret` for
   * the Payment Element; on the wallet rail it may need SCA (thrown as
   * `NexusPaymentsError` with `authRequestId`).
   */
  purchase(input: NexusPurchaseInput): Promise<NexusPurchaseResult>;
  /** Finalise a Stripe purchase after the Payment Element confirms. */
  confirmStripePayment(params: {
    subscriptionId: string;
    subscriberType: string;
    stripePaymentIntentId: string;
  }): Promise<unknown>;
  topUpCredits(input: NexusCreditTopUpInput): Promise<unknown>;
  getCreditBalance(subscriptionId: string): Promise<unknown>;
  listSubscriptions(params?: Record<string, unknown>): Promise<unknown>;
}

export function createNexusPaymentsClient(opts: { send: NexusPaymentSend }): NexusPaymentsClient {
  const { send } = opts;
  return {
    async listOffers(params = {}) {
      const body = unwrap<any>(await send(OFFER_LIST, params));
      return (body?.offers || body?.items || body || []) as NexusOffer[];
    },
    async getOffer(offerId) {
      const body = unwrap<any>(await send(OFFER_GET, { offerId }));
      return (body?.offer || body) as NexusOffer;
    },
    async quote(params) {
      return unwrap<NexusCheckoutQuote>(await send(CHECKOUT_QUOTE, params));
    },
    async purchase(input) {
      return unwrap<NexusPurchaseResult>(await send(PURCHASE, input));
    },
    async confirmStripePayment(params) {
      return unwrap(
        await send(CONFIRM, {
          id: params.subscriptionId,
          subscriberType: params.subscriberType,
          stripePaymentIntentId: params.stripePaymentIntentId,
        }),
      );
    },
    async topUpCredits(input) {
      return unwrap(await send(CREDIT_TOPUP, input as unknown as Record<string, unknown>));
    },
    async getCreditBalance(subscriptionId) {
      return unwrap(await send(CREDIT_BALANCE, { subscriptionId }));
    },
    async listSubscriptions(params = {}) {
      return unwrap(await send(SUBSCRIPTION_LIST, params));
    },
  };
}
