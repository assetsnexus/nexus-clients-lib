import { describe, expect, it, vi } from 'vitest';
import { createNexusPaymentsClient, NexusPaymentsError } from './client.js';
import { handleStripeReturn, mountStripePaymentElement } from './stripe.js';

describe('createNexusPaymentsClient', () => {
  it('lists offers from a raw command response', async () => {
    const send = vi.fn(async () => ({
      responseCode: 200,
      responseObject: { offers: [{ offerId: 'o1' }] },
    }));
    const client = createNexusPaymentsClient({ send });
    await expect(client.listOffers()).resolves.toEqual([{ offerId: 'o1' }]);
    expect(send).toHaveBeenCalledWith('anx.marketplace.offer.list', {});
  });

  it('accepts a NexusClient SendResult', async () => {
    const send = vi.fn(async () => ({ ok: true, kind: 'ok', data: { offer: { offerId: 'o2' } } }));
    const client = createNexusPaymentsClient({ send });
    await expect(client.getOffer('o2')).resolves.toEqual({ offerId: 'o2' });
  });

  it('purchases and returns the Stripe client secret', async () => {
    const send = vi.fn(async () => ({
      responseCode: 200,
      responseObject: { clientSecret: 'cs_1', checkoutMode: 'stripe' },
    }));
    const client = createNexusPaymentsClient({ send });
    const r = await client.purchase({ offerId: 'o1', subscriberType: 'USER', subscriberId: 'u1' });
    expect(r.clientSecret).toBe('cs_1');
  });

  it('throws a typed error on a non-200', async () => {
    const send = vi.fn(async () => ({
      responseCode: 409,
      errorObjects: [{ code: 'SELLER_STRIPE_CHARGES_DISABLED', message: 'nope' }],
    }));
    const client = createNexusPaymentsClient({ send });
    await expect(
      client.purchase({ offerId: 'o1', subscriberType: 'USER', subscriberId: 'u1' }),
    ).rejects.toBeInstanceOf(NexusPaymentsError);
  });

  it('surfaces SCA as a typed error with the auth request id', async () => {
    const send = vi.fn(async () => ({
      ok: false,
      kind: 'sca_required',
      authRequestId: 'auth_1',
    }));
    const client = createNexusPaymentsClient({ send });
    await expect(
      client.purchase({ offerId: 'o1', subscriberType: 'USER', subscriberId: 'u1' }),
    ).rejects.toMatchObject({ code: 'SCA_REQUIRED', authRequestId: 'auth_1' });
  });

  it('surfaces a raw 202 SCA response with the auth request id', async () => {
    const send = vi.fn(async () => ({
      responseCode: 202,
      responseObject: { authRequestId: 'auth_2' },
    }));
    const client = createNexusPaymentsClient({ send });
    await expect(
      client.purchase({ offerId: 'o1', subscriberType: 'USER', subscriberId: 'u1' }),
    ).rejects.toMatchObject({ code: 'SCA_REQUIRED', httpStatus: 202, authRequestId: 'auth_2' });
  });
});

describe('Stripe Payment Element helper', () => {
  it('mounts the payment element (not card-only) and confirms', async () => {
    const element = { mount: vi.fn(), destroy: vi.fn() };
    const elements = { create: vi.fn(() => element) };
    const stripe = {
      elements: vi.fn(() => elements),
      confirmPayment: vi.fn(async () => ({ paymentIntent: { id: 'pi_1', status: 'succeeded' } })),
      retrievePaymentIntent: vi.fn(),
    };
    const mounted = mountStripePaymentElement({
      stripe: stripe as any,
      clientSecret: 'cs_1',
      container: {} as HTMLElement,
    });
    expect(elements.create).toHaveBeenCalledWith('payment', undefined);
    expect(element.mount).toHaveBeenCalled();
    const r = await mounted.confirm('https://app.example/offer');
    expect(r.paymentIntent?.id).toBe('pi_1');
    expect(stripe.confirmPayment).toHaveBeenCalledWith(
      expect.objectContaining({ redirect: 'if_required' }),
    );
  });

  it('resolves the subscription id from the return query', async () => {
    const stripe = {
      elements: vi.fn(),
      confirmPayment: vi.fn(),
      retrievePaymentIntent: vi.fn(async () => ({
        paymentIntent: { id: 'pi_1', status: 'succeeded', metadata: { order_id: 'sub_1' } },
      })),
    };
    const r = await handleStripeReturn({
      stripe: stripe as any,
      query: { payment_intent_client_secret: 'cs_1' },
    });
    expect(r).toEqual({ paymentIntentId: 'pi_1', subscriptionId: 'sub_1', status: 'succeeded' });
  });
});
