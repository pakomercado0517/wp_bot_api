import { DateTime } from 'luxon';

export type SlotHour = {
  weekday: number;
  opensAt: string;
  closesAt: string;
  breakStartsAt?: string | null;
  breakEndsAt?: string | null;
};

export type SlotAppointment = {
  startsAt: Date;
  endsAt: Date;
};

export type AvailableSlot = {
  startsAtUtc: string;
  label: string;
};

export type StaffBoundAppointment = SlotAppointment & {
  staffId: string;
};

type ListDaysInput = {
  timezone: string;
  hours: SlotHour[];
  durationMinutes: number;
  cleanupMinutes?: number;
  appointments: SlotAppointment[];
  closedDates?: string[];
  from: DateTime;
  dayCount: number;
};

type ListSlotsInput = {
  timezone: string;
  date: string;
  hours: SlotHour[];
  durationMinutes: number;
  cleanupMinutes?: number;
  appointments: SlotAppointment[];
  closedDates?: string[];
  now: DateTime;
};

function overlaps(
  startMs: number,
  endMs: number,
  appointments: SlotAppointment[],
): boolean {
  return appointments.some((appointment) => {
    const apptStart = appointment.startsAt.getTime();
    const apptEnd = appointment.endsAt.getTime();
    return startMs < apptEnd && endMs > apptStart;
  });
}

function hourForWeekday(
  hours: SlotHour[],
  weekday: number,
): SlotHour | undefined {
  return hours.find((hour) => hour.weekday === weekday);
}

/** Luxon weekday (Mon=1..Sun=7) → schema weekday (Sun=0..Sat=6). */
function toSchemaWeekday(luxonWeekday: number): number {
  return luxonWeekday === 7 ? 0 : luxonWeekday;
}

function clockOnDay(day: DateTime, value: string): DateTime | null {
  const [hour, minute] = value.split(':').map(Number);
  if (
    hour === undefined ||
    minute === undefined ||
    Number.isNaN(hour) ||
    Number.isNaN(minute)
  ) {
    return null;
  }

  return day.set({ hour, minute, second: 0, millisecond: 0 });
}

/** Ventanas de atención del día. Con comida, la tarde arranca al terminar el receso. */
function attendanceWindows(
  day: DateTime,
  businessHour: SlotHour,
): Array<{ start: DateTime; end: DateTime }> | null {
  const opens = clockOnDay(day, businessHour.opensAt);
  const closes = clockOnDay(day, businessHour.closesAt);
  if (opens === null || closes === null || opens >= closes) {
    return null;
  }

  const breakStartsAt = businessHour.breakStartsAt ?? null;
  const breakEndsAt = businessHour.breakEndsAt ?? null;
  if (breakStartsAt === null || breakEndsAt === null) {
    return [{ start: opens, end: closes }];
  }

  const breakStart = clockOnDay(day, breakStartsAt);
  const breakEnd = clockOnDay(day, breakEndsAt);
  if (
    breakStart === null ||
    breakEnd === null ||
    !(opens < breakStart && breakStart < breakEnd && breakEnd < closes)
  ) {
    return [{ start: opens, end: closes }];
  }

  return [
    { start: opens, end: breakStart },
    { start: breakEnd, end: closes },
  ];
}

export function listAvailableSlots(input: ListSlotsInput): AvailableSlot[] {
  const day = DateTime.fromISO(input.date, { zone: input.timezone });
  if (!day.isValid) {
    return [];
  }

  if ((input.closedDates ?? []).includes(input.date)) {
    return [];
  }

  const businessHour = hourForWeekday(
    input.hours,
    toSchemaWeekday(day.weekday),
  );
  if (!businessHour) {
    return [];
  }

  const windows = attendanceWindows(day, businessHour);
  if (windows === null) {
    return [];
  }

  const nowUtc = input.now.toUTC();
  const slots: AvailableSlot[] = [];
  const cleanupMinutes = input.cleanupMinutes ?? 0;
  const blockedMinutes = input.durationMinutes + cleanupMinutes;

  for (const window of windows) {
    let cursor = window.start;

    while (cursor.plus({ minutes: input.durationMinutes }) <= window.end) {
      const end = cursor.plus({ minutes: blockedMinutes });
      const startUtc = cursor.toUTC();
      const endUtc = end.toUTC();

      if (startUtc >= nowUtc) {
        const startMs = startUtc.toMillis();
        const endMs = endUtc.toMillis();
        if (!overlaps(startMs, endMs, input.appointments)) {
          slots.push({
            startsAtUtc: startUtc.toISO()!,
            label: cursor.toFormat('HH:mm'),
          });
        }
      }

      cursor = cursor.plus({ minutes: input.durationMinutes });
    }
  }

  return slots;
}

export function listAvailableDays(input: ListDaysInput): string[] {
  const start = input.from.setZone(input.timezone).startOf('day');
  const days: string[] = [];

  for (let offset = 0; offset < input.dayCount; offset += 1) {
    const day = start.plus({ days: offset });
    const date = day.toISODate();
    if (date === null) {
      continue;
    }

    const slots = listAvailableSlots({
      timezone: input.timezone,
      date,
      hours: input.hours,
      durationMinutes: input.durationMinutes,
      ...(input.cleanupMinutes !== undefined
        ? { cleanupMinutes: input.cleanupMinutes }
        : {}),
      appointments: input.appointments,
      ...(input.closedDates !== undefined ? { closedDates: input.closedDates } : {}),
      now: input.from,
    });

    if (slots.length > 0) {
      days.push(date);
    }
  }

  return days;
}

type StaffSlotsInput = {
  timezone: string;
  date: string;
  hours: SlotHour[];
  durationMinutes: number;
  cleanupMinutes?: number;
  staffIds: string[];
  appointments: StaffBoundAppointment[];
  closedDates?: string[];
  now: DateTime;
};

function slotsForOneStaff(
  input: StaffSlotsInput,
  staffId: string,
): AvailableSlot[] {
  return listAvailableSlots({
    timezone: input.timezone,
    date: input.date,
    hours: input.hours,
    durationMinutes: input.durationMinutes,
    ...(input.cleanupMinutes !== undefined
      ? { cleanupMinutes: input.cleanupMinutes }
      : {}),
    appointments: input.appointments.filter(
      (appointment) => appointment.staffId === staffId,
    ),
    ...(input.closedDates !== undefined ? { closedDates: input.closedDates } : {}),
    now: input.now,
  });
}

/** Hueco libre si al menos una de las personas lo tiene libre. */
export function listAvailableSlotsForStaff(input: StaffSlotsInput): AvailableSlot[] {
  const merged = new Map<string, AvailableSlot>();

  for (const staffId of input.staffIds) {
    for (const slot of slotsForOneStaff(input, staffId)) {
      if (!merged.has(slot.startsAtUtc)) {
        merged.set(slot.startsAtUtc, slot);
      }
    }
  }

  return [...merged.values()].sort((left, right) =>
    left.startsAtUtc.localeCompare(right.startsAtUtc),
  );
}

export function listAvailableDaysForStaff(
  input: Omit<StaffSlotsInput, 'date'> & {
    from: DateTime;
    dayCount: number;
  },
): string[] {
  const start = input.from.setZone(input.timezone).startOf('day');
  const days: string[] = [];

  for (let offset = 0; offset < input.dayCount; offset += 1) {
    const day = start.plus({ days: offset });
    const date = day.toISODate();
    if (date === null) {
      continue;
    }

    const slots = listAvailableSlotsForStaff({
      timezone: input.timezone,
      date,
      hours: input.hours,
      durationMinutes: input.durationMinutes,
      ...(input.cleanupMinutes !== undefined
        ? { cleanupMinutes: input.cleanupMinutes }
        : {}),
      staffIds: input.staffIds,
      appointments: input.appointments,
      ...(input.closedDates !== undefined ? { closedDates: input.closedDates } : {}),
      now: input.from,
    });

    if (slots.length > 0) {
      days.push(date);
    }
  }

  return days;
}
