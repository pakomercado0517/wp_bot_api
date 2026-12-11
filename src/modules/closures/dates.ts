import { DateTime } from 'luxon';

export function calendarDateToDb(isoDate: string): Date {
  return DateTime.fromISO(isoDate, { zone: 'utc' }).startOf('day').toJSDate();
}

export function dbDateToCalendar(value: Date): string | null {
  return DateTime.fromJSDate(value, { zone: 'utc' }).toISODate();
}

export function businessToday(timezone: string, now: DateTime): string | null {
  return now.setZone(timezone).toISODate();
}

export function closureWindow(
  timezone: string,
  now: DateTime,
  dayCount: number,
): { from: Date; until: Date } | null {
  const start = now.setZone(timezone).startOf('day');
  const startIso = start.toISODate();
  const endIso = start.plus({ days: dayCount }).toISODate();
  if (startIso === null || endIso === null) {
    return null;
  }

  return {
    from: calendarDateToDb(startIso),
    until: calendarDateToDb(endIso),
  };
}

export function instantToBusinessDate(instant: Date, timezone: string): string | null {
  return DateTime.fromJSDate(instant, { zone: 'utc' }).setZone(timezone).toISODate();
}
