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
