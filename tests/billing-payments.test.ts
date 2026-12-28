import { DateTime } from 'luxon';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';
import type {
  OperatorBilling,
  PaymentItem,
  PaymentMutationResponse,
} from '../src/types/billing.js';
import type { OperatorBusinessListItem } from '../src/types/operator.js';
import { registerWithInvite } from './helpers/register.js';

const OPERATOR_KEY = process.env.OPERATOR_ACCESS_KEY ?? '';
const ZONE = 'America/Mexico_City';
const RUN_ID = `pay-${DateTime.utc().toMillis()}`;
const app = createApp();

type Tenant = { businessId: string; accessToken: string };

let counter = 0;

async function registerTenant(): Promise<Tenant> {
  counter += 1;
  const auth = await registerWithInvite(app, {
    email: `${RUN_ID}-${counter}@example.test`,
    password: 'Password123!',
    name: 'Dueño',
    businessName: `Pagos ${RUN_ID} ${counter}`,
    timezone: ZONE,
  });
  const user = await prisma.user.findUniqueOrThrow({
    where: { email: `${RUN_ID}-${counter}@example.test` },
    select: { businessId: true },
  });
  return { businessId: user.businessId, accessToken: auth.accessToken };
}

function today(): DateTime {
  return DateTime.utc().setZone(ZONE);
}

function endOfDayIso(day: DateTime): string {
  return day.endOf('day').toUTC().toISO()!;
}

function paymentBody(overrides: Record<string, string | number | undefined> = {}) {
  counter += 1;
  return {
    amount: 500,
    method: 'SPEI',
    reference: `${RUN_ID}-ref-${counter}`,
    paidOn: today().toISODate()!,
    months: 1,
    ...overrides,
  };
}

function base(businessId: string): string {
  return `/api/operator/businesses/${businessId}`;
}

function pay(businessId: string, body: object) {
  return request(app)
    .post(`${base(businessId)}/payments`)
    .set('X-Operator-Key', OPERATOR_KEY)
    .send(body);
}

function voidPayment(businessId: string, paymentId: string) {
  return request(app)
    .post(`${base(businessId)}/payments/${paymentId}/void`)
    .set('X-Operator-Key', OPERATOR_KEY);
}

function adjust(businessId: string, body: object) {
  return request(app)
    .patch(`${base(businessId)}/subscription`)
    .set('X-Operator-Key', OPERATOR_KEY)
    .send(body);
}

async function billingOf(businessId: string): Promise<OperatorBilling> {
  const response = await request(app)
    .get(`${base(businessId)}/billing`)
    .set('X-Operator-Key', OPERATOR_KEY);
  expect(response.status).toBe(200);
  return response.body as OperatorBilling;
}

describe('billing payments', () => {
  let tenant: Tenant;
  let other: Tenant;

  beforeAll(async () => {
    tenant = await registerTenant();
    other = await registerTenant();
  });

  it('starts suspended and shows the owner where to transfer', async () => {
    const response = await request(app)
      .get('/api/business/billing')
      .set('Authorization', `Bearer ${tenant.accessToken}`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      status: 'SUSPENDED',
      paidUntil: null,
      graceEndsAt: null,
      transfer: {
        beneficiary: 'Titular de Prueba',
        bank: 'Banco de Prueba',
        clabe: '012345678901234567',
      },
    });
  });

  it('requires the operator key', async () => {
    const response = await request(app)
      .post(`${base(tenant.businessId)}/payments`)
      .set('Authorization', `Bearer ${tenant.accessToken}`)
      .send(paymentBody());

    expect(response.status).toBe(401);
    expect(response.body).toMatchObject({ error: { code: 'OPERATOR_UNAUTHORIZED' } });
  });

  it('validates the body', async () => {
    const invalid = [
      paymentBody({ reference: undefined }),
      paymentBody({ amount: 10.555 }),
      paymentBody({ amount: 0 }),
      paymentBody({ months: 13 }),
      paymentBody({ method: 'OTHER' }),
      paymentBody({ paidOn: today().plus({ days: 1 }).toISODate()! }),
    ];

    for (const body of invalid) {
      const response = await pay(tenant.businessId, body);
      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ error: { code: 'VALIDATION_ERROR' } });
    }
  });

  it('activates on the first payment and adds early payments at the end', async () => {
    const first = await pay(tenant.businessId, paymentBody({ amount: 499.99 }));
    expect(first.status).toBe(201);
    const firstBody = first.body as PaymentMutationResponse;
    const firstEnd = today().endOf('day').plus({ months: 1 });
    expect(firstBody.payment.amount).toBe('499.99');
    expect(firstBody.payment.paidOn).toBe(today().toISODate());
    expect(firstBody.billing.status).toBe('ACTIVE');
    expect(firstBody.billing.paidUntil).toBe(endOfDayIso(firstEnd));

    const second = await pay(
      tenant.businessId,
      paymentBody({ method: 'CREDIT_CARD', reference: undefined, months: 2 }),
    );
    expect(second.status).toBe(201);
    expect((second.body as PaymentMutationResponse).billing.paidUntil).toBe(
      endOfDayIso(firstEnd.plus({ months: 2 })),
    );
  });

  it('counts from today when the payment is late', async () => {
    const late = await registerTenant();
    await adjust(late.businessId, {
      paidUntilDate: today().minus({ days: 3 }).toISODate(),
    });
    expect((await billingOf(late.businessId)).status).toBe('GRACE');

    const response = await pay(late.businessId, paymentBody({ method: 'CASH' }));
    expect((response.body as PaymentMutationResponse).billing.paidUntil).toBe(
      endOfDayIso(today().endOf('day').plus({ months: 1 })),
    );
  });

  it('rejects a repeated SPEI reference until it is voided', async () => {
    const payer = await registerTenant();
    const body = paymentBody({ reference: `${RUN_ID}-repetida` });
    const first = await pay(payer.businessId, body);
    expect(first.status).toBe(201);

    const repeated = await pay(other.businessId, {
      ...body,
      reference: body.reference!.toString().toUpperCase(),
    });
    expect(repeated.status).toBe(409);
    expect(repeated.body).toMatchObject({ error: { code: 'PAYMENT_REFERENCE_TAKEN' } });
    expect((await billingOf(other.businessId)).paidUntil).toBeNull();

    await voidPayment(payer.businessId, (first.body as PaymentMutationResponse).payment.id);
    expect((await pay(payer.businessId, body)).status).toBe(201);
  });

  it('does not lose a period when two payments arrive at once', async () => {
    const payer = await registerTenant();
    const responses = await Promise.all([
      pay(payer.businessId, paymentBody()),
      pay(payer.businessId, paymentBody()),
    ]);

    expect(responses.map((response) => response.status)).toEqual([201, 201]);
    expect((await billingOf(payer.businessId)).paidUntil).toBe(
      endOfDayIso(today().endOf('day').plus({ months: 1 }).plus({ months: 1 })),
    );
  });

  it('voids only the latest payment and restores the previous state', async () => {
    const payer = await registerTenant();
    await adjust(payer.businessId, { billingExempt: true });
    const first = (await pay(payer.businessId, paymentBody()))
      .body as PaymentMutationResponse;
    expect(first.billing.billingExempt).toBe(false);
    const second = (await pay(payer.businessId, paymentBody()))
      .body as PaymentMutationResponse;

    const older = await voidPayment(payer.businessId, first.payment.id);
    expect(older.status).toBe(409);
    expect(older.body).toMatchObject({ error: { code: 'PAYMENT_NOT_VOIDABLE' } });

    const latest = await voidPayment(payer.businessId, second.payment.id);
    expect(latest.status).toBe(200);
    expect((latest.body as PaymentMutationResponse).billing.paidUntil).toBe(
      first.billing.paidUntil,
    );

    const again = await voidPayment(payer.businessId, second.payment.id);
    expect(again.body).toMatchObject({ error: { code: 'PAYMENT_ALREADY_VOIDED' } });

    const last = await voidPayment(payer.businessId, first.payment.id);
    expect((last.body as PaymentMutationResponse).billing).toEqual({
      status: 'EXEMPT',
      billingExempt: true,
      paidUntil: null,
      graceEndsAt: null,
    });
  });

  it('keeps each business isolated', async () => {
    const payer = await registerTenant();
    const created = (await pay(payer.businessId, paymentBody()))
      .body as PaymentMutationResponse;

    const foreign = await voidPayment(other.businessId, created.payment.id);
    expect(foreign.status).toBe(404);
    expect(foreign.body).toMatchObject({ error: { code: 'PAYMENT_NOT_FOUND' } });

    const list = await request(app)
      .get(`${base(other.businessId)}/payments`)
      .set('X-Operator-Key', OPERATOR_KEY);
    expect(list.body as PaymentItem[]).toEqual([]);

    const missing = await pay('no-existe', paymentBody());
    expect(missing.status).toBe(404);
    expect(missing.body).toMatchObject({ error: { code: 'BUSINESS_NOT_FOUND' } });
  });

  it('adjusts the subscription and shows the status in the operator list', async () => {
    const empty = await adjust(tenant.businessId, {});
    expect(empty.status).toBe(400);

    const cut = await adjust(tenant.businessId, { paidUntilDate: null });
    expect(cut.body).toMatchObject({ status: 'SUSPENDED', paidUntil: null });

    const list = await request(app)
      .get('/api/operator/businesses')
      .set('X-Operator-Key', OPERATOR_KEY);
    const item = (list.body as OperatorBusinessListItem[]).find(
      (business) => business.id === tenant.businessId,
    );
    expect(item).toMatchObject({ billingStatus: 'SUSPENDED', paidUntil: null });
  });
});
