import { DateTime } from 'luxon';
import { describe, expect, it } from 'vitest';
import {
  listAvailableDays,
  listAvailableSlots,
  listAvailableSlotsForStaff,
} from '../src/bot/slots.js';

const timezone = 'America/Mexico_City';

describe('listAvailableSlots', () => {
  it('returns empty when the day is closed', () => {
    // 2025-03-09 is Sunday → schema weekday 0
    const slots = listAvailableSlots({
      timezone,
      date: '2025-03-09',
      hours: [{ weekday: 1, opensAt: '10:00', closesAt: '12:00' }],
      durationMinutes: 30,
      appointments: [],
      now: DateTime.fromISO('2025-03-01T12:00:00Z'),
    });
    expect(slots).toEqual([]);
  });

  it('excludes overlapping appointments', () => {
    // Monday 2025-03-10
    const bookedStart = DateTime.fromISO('2025-03-10T16:00:00Z'); // 10:00 CDMX
    const bookedEnd = bookedStart.plus({ minutes: 30 });

    const slots = listAvailableSlots({
      timezone,
      date: '2025-03-10',
      hours: [{ weekday: 1, opensAt: '10:00', closesAt: '12:00' }],
      durationMinutes: 30,
      appointments: [
        {
          startsAt: bookedStart.toJSDate(),
          endsAt: bookedEnd.toJSDate(),
        },
      ],
      now: DateTime.fromISO('2025-03-01T12:00:00Z'),
    });

    const labels = slots.map((slot) => slot.label);
    expect(labels).not.toContain('10:00');
    expect(labels).toContain('10:30');
    expect(labels).toContain('11:00');
    expect(labels).toContain('11:30');
  });

  it('hides the slot that starts when the service ends if cleanup is stored on the appointment', () => {
    const bookedStart = DateTime.fromISO('2025-03-10T16:00:00Z');

    const withCleanup = listAvailableSlots({
      timezone,
      date: '2025-03-10',
      hours: [{ weekday: 1, opensAt: '10:00', closesAt: '12:00' }],
      durationMinutes: 30,
      cleanupMinutes: 10,
      appointments: [
        {
          startsAt: bookedStart.toJSDate(),
          endsAt: bookedStart.plus({ minutes: 40 }).toJSDate(),
        },
      ],
      now: DateTime.fromISO('2025-03-01T12:00:00Z'),
    });
    const cleanupLabels = withCleanup.map((slot) => slot.label);
    expect(cleanupLabels).not.toContain('10:30');
    expect(cleanupLabels).toContain('11:00');

    const withoutCleanup = listAvailableSlots({
      timezone,
      date: '2025-03-10',
      hours: [{ weekday: 1, opensAt: '10:00', closesAt: '12:00' }],
      durationMinutes: 30,
      cleanupMinutes: 0,
      appointments: [
        {
          startsAt: bookedStart.toJSDate(),
          endsAt: bookedStart.plus({ minutes: 30 }).toJSDate(),
        },
      ],
      now: DateTime.fromISO('2025-03-01T12:00:00Z'),
    });
    expect(withoutCleanup.map((slot) => slot.label)).toContain('10:30');
  });

  it('drops a slot that does not fit before closing', () => {
    const slots = listAvailableSlots({
      timezone,
      date: '2025-03-10',
      hours: [{ weekday: 1, opensAt: '10:00', closesAt: '11:00' }],
      durationMinutes: 45,
      appointments: [],
      now: DateTime.fromISO('2025-03-01T12:00:00Z'),
    });

    expect(slots).toHaveLength(1);
    expect(slots[0]?.label).toBe('10:00');
  });

  it('filters past slots for today', () => {
    // Monday; now is 16:15 UTC = 10:15 CDMX → 10:00 already past
    const slots = listAvailableSlots({
      timezone,
      date: '2025-03-10',
      hours: [{ weekday: 1, opensAt: '10:00', closesAt: '12:00' }],
      durationMinutes: 30,
      appointments: [],
      now: DateTime.fromISO('2025-03-10T16:15:00Z'),
    });

    const labels = slots.map((slot) => slot.label);
    expect(labels).not.toContain('10:00');
    expect(labels).toContain('10:30');
  });
});

describe('listAvailableDays', () => {
  it('only includes days with at least one free slot', () => {
    const from = DateTime.fromISO('2025-03-10T12:00:00Z'); // Monday
    const days = listAvailableDays({
      timezone,
      hours: [
        { weekday: 1, opensAt: '10:00', closesAt: '11:00' },
        { weekday: 2, opensAt: '10:00', closesAt: '11:00' },
      ],
      durationMinutes: 30,
      appointments: [],
      from,
      dayCount: 3,
    });

    // Mon 10, Tue 11 open; Wed 12 closed
    expect(days).toEqual(['2025-03-10', '2025-03-11']);
  });

  it('omits a closed date even when that weekday is open', () => {
    const slots = listAvailableSlots({
      timezone,
      date: '2025-03-10',
      hours: [{ weekday: 1, opensAt: '10:00', closesAt: '12:00' }],
      durationMinutes: 30,
      appointments: [],
      closedDates: ['2025-03-10'],
      now: DateTime.fromISO('2025-03-01T12:00:00Z'),
    });
    expect(slots).toEqual([]);

    const from = DateTime.fromISO('2025-03-10T12:00:00Z');
    const days = listAvailableDays({
      timezone,
      hours: [
        { weekday: 1, opensAt: '10:00', closesAt: '11:00' },
        { weekday: 2, opensAt: '10:00', closesAt: '11:00' },
      ],
      durationMinutes: 30,
      appointments: [],
      closedDates: ['2025-03-10'],
      from,
      dayCount: 3,
    });
    expect(days).toEqual(['2025-03-11']);
  });

  it('skips the meal break and restarts the afternoon at the break end', () => {
    const slots = listAvailableSlots({
      timezone,
      date: '2025-03-10',
      hours: [
        {
          weekday: 1,
          opensAt: '10:00',
          closesAt: '19:00',
          breakStartsAt: '14:00',
          breakEndsAt: '16:00',
        },
      ],
      durationMinutes: 30,
      appointments: [],
      now: DateTime.fromISO('2025-03-01T12:00:00Z'),
    });

    const labels = slots.map((slot) => slot.label);
    expect(labels).toContain('13:30');
    expect(labels).toContain('16:00');
    expect(labels.some((label) => label >= '14:00' && label < '16:00')).toBe(false);
  });

  it('drops a slot that would run into the meal break', () => {
    const slots = listAvailableSlots({
      timezone,
      date: '2025-03-10',
      hours: [
        {
          weekday: 1,
          opensAt: '10:30',
          closesAt: '19:00',
          breakStartsAt: '14:00',
          breakEndsAt: '16:00',
        },
      ],
      durationMinutes: 60,
      appointments: [],
      now: DateTime.fromISO('2025-03-01T12:00:00Z'),
    });

    const labels = slots.map((slot) => slot.label);
    expect(labels).not.toContain('13:30');
    expect(labels).toContain('12:30');
    expect(labels).toContain('16:00');
  });

  it('starts the afternoon on the break end when duration does not land there', () => {
    const slots = listAvailableSlots({
      timezone,
      date: '2025-03-10',
      hours: [
        {
          weekday: 1,
          opensAt: '10:00',
          closesAt: '19:00',
          breakStartsAt: '14:00',
          breakEndsAt: '16:00',
        },
      ],
      durationMinutes: 45,
      appointments: [],
      now: DateTime.fromISO('2025-03-01T12:00:00Z'),
    });

    const labels = slots.map((slot) => slot.label);
    expect(labels).toContain('13:00');
    expect(labels).not.toContain('13:45');
    expect(labels).not.toContain('14:15');
    expect(labels[labels.indexOf('13:00') + 1]).toBe('16:00');
  });
});

describe('listAvailableSlotsForStaff', () => {
  it('keeps a slot when another person is already booked', () => {
    const bookedStart = DateTime.fromISO('2025-03-10T16:00:00Z');
    const slots = listAvailableSlotsForStaff({
      timezone,
      date: '2025-03-10',
      hours: [{ weekday: 1, opensAt: '10:00', closesAt: '11:00' }],
      durationMinutes: 30,
      staffIds: ['staff-a', 'staff-b'],
      appointments: [
        {
          staffId: 'staff-a',
          startsAt: bookedStart.toJSDate(),
          endsAt: bookedStart.plus({ minutes: 30 }).toJSDate(),
        },
      ],
      now: DateTime.fromISO('2025-03-01T12:00:00Z'),
    });

    expect(slots.map((slot) => slot.label)).toEqual(['10:00', '10:30']);
  });
});
