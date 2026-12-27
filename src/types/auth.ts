import { IANAZone } from 'luxon';
import { z } from 'zod';
import type { UserRole } from '../generated/prisma/client.js';

/** Contraseña fuerte para registro: min 8, mayúscula, minúscula y número. */
export const strongPasswordSchema = z
  .string()
  .min(8, 'La contraseña debe tener al menos 8 caracteres')
  .regex(/[a-z]/, 'La contraseña debe incluir al menos una letra minúscula')
  .regex(/[A-Z]/, 'La contraseña debe incluir al menos una letra mayúscula')
  .regex(/[0-9]/, 'La contraseña debe incluir al menos un número');

export const registerSchema = z.object({
  inviteToken: z.string().min(1, 'La invitación es obligatoria'),
  email: z.string().email('Email inválido'),
  password: strongPasswordSchema,
  name: z.string().min(1, 'El nombre es obligatorio'),
  businessName: z.string().min(1, 'El nombre del negocio es obligatorio'),
  timezone: z
    .string()
    .min(1, 'La zona horaria no puede estar vacía')
    .refine((tz) => IANAZone.isValidZone(tz), 'Zona horaria IANA inválida')
    .default('America/Mexico_City'),
  evolutionInstanceName: z
    .string()
    .min(1, 'El nombre de instancia no puede estar vacío')
    .optional(),
});

export type RegisterBody = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: z.string().email('Email inválido'),
  password: z.string().min(8, 'La contraseña debe tener al menos 8 caracteres'),
});

export type LoginBody = z.infer<typeof loginSchema>;

export const refreshSchema = z.object({
  refreshToken: z.string().min(1, 'El refreshToken es obligatorio'),
});

export type RefreshBody = z.infer<typeof refreshSchema>;

export const logoutSchema = z.object({
  refreshToken: z.string().min(1, 'El refreshToken es obligatorio'),
});

export type LogoutBody = z.infer<typeof logoutSchema>;

export const forgotPasswordSchema = z.object({
  email: z.string().email('Email inválido'),
});

export type ForgotPasswordBody = z.infer<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z.object({
  token: z.string().min(1, 'El token es obligatorio'),
  password: strongPasswordSchema,
});

export type ResetPasswordBody = z.infer<typeof resetPasswordSchema>;

export const verifyEmailSchema = z.object({
  token: z.string().min(1, 'El token es obligatorio'),
});

export type VerifyEmailBody = z.infer<typeof verifyEmailSchema>;

export const resendVerificationSchema = z.object({
  email: z.string().email('Email inválido'),
});

export type ResendVerificationBody = z.infer<typeof resendVerificationSchema>;

export const changeEmailSchema = z.object({
  email: z.string().email('Email inválido'),
  password: z.string().min(8, 'La contraseña debe tener al menos 8 caracteres'),
});

export type ChangeEmailBody = z.infer<typeof changeEmailSchema>;

export type AuthUser = {
  id: string;
  businessId: string;
  email: string;
  name: string;
  role: UserRole;
  emailVerified: boolean;
  pendingEmail: string | null;
};

export type AuthTokenResponse = {
  accessToken: string;
  refreshToken: string;
  user: AuthUser;
};

export type MessageResponse = {
  message: string;
};
