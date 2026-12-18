/**
 * Types for the headless Nexus payments client.
 *
 * The client is transport-agnostic: it takes a `send` function and speaks the
 * same `anx.marketplace.*` / `anx.subscription.*` commands the portal uses, so
 * desktop, the Nexus app, and OAuth apps share one implementation.
 */

export type NexusPaymentSend = (
  command: string,
  payload?: Record<string, unknown>,
  opts?: { requestId?: string; idempotencyKey?: string },
) => Promise<unknown>;

export interface NexusOfferPriceTier {
  tier: string;
  currency: string;
  amountMinor: number;
  cadence?: 'ONE_TIME' | 'PREPAY' | 'MONTHLY' | 'QUARTERLY' | 'YEARLY' | string;
}

export interface NexusOffer {
  offerId: string;
  slug?: string;
  title?: string;
  descriptionMd?: string;
  subscriptionTypeId?: string;
  billingModel?: 'subscription' | 'prepaid_credits' | 'payg_wallet' | 'byok' | string;
  resellerOrgId?: string;
  resellerMode?: 'integration' | 'native' | string;
  paymentRouting?: 'anx_managed' | 'reseller_stripe' | 'either' | string;
  priceTiers?: NexusOfferPriceTier[];
  paymentConfig?: {
    enableWalletPayment?: boolean;
    enableStripePayment?: boolean;
    sellerReceiveWalletId?: string;
    stripeConnectAccountId?: string;
  };
  status?: string;
  [key: string]: unknown;
}

export interface NexusCheckoutQuote {
  price?: {
    displayAmountMinor: number;
    currency: string;
    basis?: 'gross' | 'net';
    grossAmountMinor?: number;
  };
  withdrawal?: { required: boolean; text?: Record<string, string> };
  billingMode?: string;
  liveBilled?: boolean;
  realTransactionNotice?: string;
  stripePublishableKey?: string;
  [key: string]: unknown;
}

export interface NexusPurchaseInput {
  offerId: string;
  subscriberType: 'USER' | 'ORG' | 'ASSET';
  subscriberId: string;
  regionCode?: string;
  paymentRoutingOverride?: 'anx_managed' | 'reseller_stripe' | 'either';
  creditPreferences?: { minBalanceMinor?: number; autoTopUpMinor?: number };
  withdrawalWaiver?: unknown;
  payerOrgId?: string;
  sandboxRiskAccepted?: boolean;
  realTransactionAcknowledged?: boolean;
  consentVersion?: string;
  fxQuoteId?: string;
  [key: string]: unknown;
}

export interface NexusPurchaseResult {
  subscription?: { _id: string; [key: string]: unknown };
  clientSecret?: string;
  paymentIntentId?: string;
  status?: string;
  checkoutMode?: 'stripe' | 'wallet' | string;
  checkout?: {
    planMinor?: number;
    creditLoadMinor?: number;
    totalMinor?: number;
    currency?: string;
    anxFeeMinor?: number;
    buyerTotalMinor?: number;
  };
  [key: string]: unknown;
}

export interface NexusCreditTopUpInput {
  subscriptionId: string;
  units?: number;
  amountMinor?: number;
  rail: 'wallet' | 'stripe';
  idempotencyKey: string;
  walletId?: string;
  realTransactionAcknowledged?: boolean;
  consentVersion?: string;
}

export interface NexusStripeReturn {
  paymentIntentId: string;
  subscriptionId?: string;
  status: string;
}
