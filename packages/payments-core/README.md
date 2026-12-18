# @nexus/payments-core

Headless Nexus payments client for "pay / buy" buttons. It wraps the
marketplace and credits commands and provides a Stripe Payment Element helper,
so desktop, the Nexus app, and OAuth apps share one implementation.

## Install

```bash
npm install @nexus/payments-core @nexus/commands-client
```

## Headless client

```ts
import { createNexusPaymentsClient } from '@nexus/payments-core';

const payments = createNexusPaymentsClient({
  send: (command, payload, opts) => client.send(command, payload, opts),
});

const offers = await payments.listOffers({ status: 'PUBLISHED' });
const quote = await payments.quote({
  offerId: offers[0].offerId,
  subscriberType: 'USER',
  subscriberId: userId,
});
const purchase = await payments.purchase({
  offerId: offers[0].offerId,
  subscriberType: 'USER',
  subscriberId: userId,
});
```

`send` may return either a raw command response (`{ responseCode, responseObject }`)
or a `NexusClient` `SendResult` (`{ ok, kind, data }`). A 202 SCA response is
thrown as `NexusPaymentsError` with `code: 'SCA_REQUIRED'` and `authRequestId`.

## Stripe Payment Element (web / Electron)

```ts
import { mountStripePaymentElement, handleStripeReturn } from '@nexus/payments-core';

const mounted = mountStripePaymentElement({
  stripe: window.Stripe(publishableKey),
  clientSecret: purchase.clientSecret!,
  container: document.getElementById('payment')!,
});

const result = await mounted.confirm(window.location.href);
if (result.error) {
  // show result.error.message
} else if (result.paymentIntent) {
  await payments.confirmStripePayment({
    subscriptionId: purchase.subscription!._id,
    subscriberType: 'USER',
    stripePaymentIntentId: result.paymentIntent.id,
  });
}
// Redirect methods (Wero, SEPA, …) navigate to return_url; on return:
const returned = await handleStripeReturn({ stripe, query: route.query });
```

The element is `payment`, not `card`, so Wero, SEPA, Klarna, iDEAL and
Bancontact appear next to cards. Recurring plans and auto top-up exclude
single-use methods server-side; the element simply shows what the intent allows.

## React Native

There is no DOM in React Native. Use the headless client there and a WebView
(or the native Stripe SDK) for the element itself.
