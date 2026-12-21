import { prisma } from '../../lib/prisma.js';
import { AppError } from '../../middleware/error-handler.js';
import type { AuthUser } from '../../types/auth.js';

export async function getMeService(userId: string): Promise<AuthUser> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      businessId: true,
      email: true,
      name: true,
      role: true,
      emailVerifiedAt: true,
      pendingEmail: true,
    },
  });

  if (!user) {
    throw new AppError('Usuario no encontrado', 404, 'USER_NOT_FOUND');
  }

  return {
    id: user.id,
    businessId: user.businessId,
    email: user.email,
    name: user.name,
    role: user.role,
    emailVerified: user.emailVerifiedAt !== null,
    pendingEmail: user.pendingEmail,
  };
}
