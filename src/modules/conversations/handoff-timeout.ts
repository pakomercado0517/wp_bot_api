import { DateTime } from 'luxon';

/** El plazo se cumple estrictamente después de lastMessageAt más los minutos del negocio. */
export function isHandoffTimedOut(
  previousLastMessageAt: Date | null,
  timeoutMinutes: number,
  now: DateTime,
): boolean {
  if (previousLastMessageAt === null) {
    return false;
  }

  const deadline = DateTime.fromJSDate(previousLastMessageAt, { zone: 'utc' })
    .plus({ minutes: timeoutMinutes })
    .toUTC();

  return deadline < now;
}
