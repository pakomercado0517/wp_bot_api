import type { Request, RequestHandler, Response } from 'express';
import type {
  ForgotPasswordBody,
  LoginBody,
  LogoutBody,
  RefreshBody,
  RegisterBody,
  ResendVerificationBody,
  ResetPasswordBody,
  VerifyEmailBody,
} from '../../types/auth.js';
import { asyncHandler } from '../../utils/async-handler.js';
import {
  forgotPasswordService,
  loginService,
  logoutService,
  refreshService,
  registerService,
  resendVerificationService,
  resetPasswordService,
  verifyEmailService,
  confirmEmailChangeService,
} from './service.js';

export const register: RequestHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const body = req.body as RegisterBody;
    const response = await registerService(body);
    res.status(201).json(response);
  },
);

export const login: RequestHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const body = req.body as LoginBody;
    const response = await loginService(body);
    res.status(200).json(response);
  },
);

export const refresh: RequestHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const body = req.body as RefreshBody;
    const response = await refreshService(body);
    res.status(200).json(response);
  },
);

export const logout: RequestHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const body = req.body as LogoutBody;
    const response = await logoutService(body);
    res.status(200).json(response);
  },
);

export const forgotPassword: RequestHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const body = req.body as ForgotPasswordBody;
    const response = await forgotPasswordService(body);
    res.status(200).json(response);
  },
);

export const resetPassword: RequestHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const body = req.body as ResetPasswordBody;
    const response = await resetPasswordService(body);
    res.status(200).json(response);
  },
);

export const verifyEmail: RequestHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const body = req.body as VerifyEmailBody;
    const response = await verifyEmailService(body);
    res.status(200).json(response);
  },
);

export const confirmEmailChange: RequestHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const body = req.body as VerifyEmailBody;
    const response = await confirmEmailChangeService(body);
    res.status(200).json(response);
  },
);

export const resendVerification: RequestHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const body = req.body as ResendVerificationBody;
    const response = await resendVerificationService(body);
    res.status(200).json(response);
  },
);
