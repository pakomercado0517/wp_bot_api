import type { Request, RequestHandler, Response } from 'express';
import { AppError } from '../../middleware/error-handler.js';
import type {
  CreatePaymentBody,
  PaymentParams,
  UpdateSubscriptionBody,
} from '../../types/billing.js';
import type { OperatorBusinessIdParams } from '../../types/operator.js';
import { asyncHandler } from '../../utils/async-handler.js';
import {
  createPaymentService,
  getOperatorBillingService,
  getOwnerBillingService,
  listPaymentsService,
  updateSubscriptionService,
  voidPaymentService,
} from './service.js';

export const getOwnerBilling: RequestHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const user = req.user;
    if (!user) {
      throw new AppError('No autenticado', 401, 'UNAUTHORIZED');
    }
    const response = await getOwnerBillingService(user.businessId);
    res.status(200).json(response);
  },
);

export const getOperatorBilling: RequestHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const { businessId } = req.params as OperatorBusinessIdParams;
    const response = await getOperatorBillingService(businessId);
    res.status(200).json(response);
  },
);

export const listPayments: RequestHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const { businessId } = req.params as OperatorBusinessIdParams;
    const response = await listPaymentsService(businessId);
    res.status(200).json(response);
  },
);

export const createPayment: RequestHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const { businessId } = req.params as OperatorBusinessIdParams;
    const body = req.body as CreatePaymentBody;
    const response = await createPaymentService(businessId, body);
    res.status(201).json(response);
  },
);

export const voidPayment: RequestHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const { businessId, paymentId } = req.params as PaymentParams;
    const response = await voidPaymentService(businessId, paymentId);
    res.status(200).json(response);
  },
);

export const updateSubscription: RequestHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const { businessId } = req.params as OperatorBusinessIdParams;
    const body = req.body as UpdateSubscriptionBody;
    const response = await updateSubscriptionService(businessId, body);
    res.status(200).json(response);
  },
);
