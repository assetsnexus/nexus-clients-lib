/**
 * Stripe Payment Element helper for web and Electron renderers.
 *
 * The Payment Element is what makes Wero, SEPA, Klarna, iDEAL and Bancontact
 * appear next to cards. A card-only element would hide them, so this helper
 * deliberately mounts `payment`, not `card`.
 *
 * React Native has no DOM: use the headless client there and a WebView (or the
 * native Stripe SDK) for the element itself.
 */

export interface StripePaymentIntentLike {
  id: string;
  status: string;
  metadata?: Record<string, string>;
}

export interface StripeElementLike {
  mount(container: HTMLElement | string): void;
  destroy(): void;
}

export interface StripeElementsLike {
  create(type: 'payment', options?: Record<string, unknown>): StripeElementLike;
}

export interface StripeLike {
  elements(opts?: { clientSecret?: string }): StripeElementsLike;
  confirmPayment(opts: {
    elements: StripeElementsLike;
    confirmParams?: { return_url?: string };
    redirect?: 'always' | 'if_required';
  }): Promise<{ error?: { message?: string }; paymentIntent?: StripePaymentIntentLike }>;
  retrievePaymentIntent(
    clientSecret: string,
  ): Promise<{ paymentIntent?: StripePaymentIntentLike }>;
}

export interface MountedStripePaymentElement {
  elements: StripeElementsLike;
  element: StripeElementLike;
  /** Confirm; for redirect methods (Wero) the browser navigates to `returnUrl`. */
  confirm(returnUrl?: string): Promise<{ error?: { message?: string }; paymentIntent?: StripePaymentIntentLike }>;
  destroy(): void;
}

export function mountStripePaymentElement(opts: {
  stripe: StripeLike;
  clientSecret: string;
  container: HTMLElement | string;
  options?: Record<string, unknown>;
}): MountedStripePaymentElement {
  const elements = opts.stripe.elements({ clientSecret: opts.clientSecret });
  const element = elements.create('payment', opts.options);
  element.mount(opts.container);
  return {
    elements,
    element,
    confirm(returnUrl) {
      return opts.stripe.confirmPayment({
        elements,
        confirmParams: returnUrl ? { return_url: returnUrl } : undefined,
        redirect: 'if_required',
      });
    },
    destroy() {
      try {
        element.destroy();
      } catch {
        /* already unmounted */
      }
    },
  };
}

/**
 * Read the Stripe return query (`?payment_intent=…&payment_intent_client_secret=…`)
 * and resolve the subscription id from the PaymentIntent metadata (`order_id`).
 */
export async function handleStripeReturn(opts: {
  stripe: StripeLike;
  query: Record<string, string | string[] | null | undefined>;
}): Promise<{ paymentIntentId: string; subscriptionId?: string; status: string } | null> {
  const raw = opts.query.payment_intent_client_secret;
  const clientSecret = Array.isArray(raw) ? raw[0] : raw;
  if (!clientSecret) return null;
  const { paymentIntent } = await opts.stripe.retrievePaymentIntent(clientSecret);
  if (!paymentIntent) return null;
  return {
    paymentIntentId: paymentIntent.id,
    subscriptionId: paymentIntent.metadata?.order_id,
    status: paymentIntent.status,
  };
}
