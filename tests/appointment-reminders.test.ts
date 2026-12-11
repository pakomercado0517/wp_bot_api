import { DateTime } from 'luxon';
import { describe, expect, it } from 'vitest';
import { decideReminder, type ReminderInput } from '../src/bot/reminders.js';

const ZONE = 'America/Mexico_City';
const NOW = DateTime.fromISO('2026-03-10T16:00:00.000Z', { zone: 'utc' });

function input(overrides: Partial<ReminderInput> = {}): ReminderInput {
  return {
    startsAt: NOW.plus({ hours: 23 }),
    timezone: ZONE,
    customerName: 'Ana',
    serviceName: 'Corte',
    reminder24hSentAt: null,
    reminder2hSentAt: null,
    now: NOW,
    ...overrides,
  };
}

describe('decideReminder', () => {
  it('builds the 24h text once and skips it after the mark', () => {
    const first = decideReminder(input());
    expect(first).not.toBeNull();
    expect(first?.kind).toBe('24h');
    expect(first?.text).toContain('Ana');
    expect(first?.text).toContain('Corte');
    expect(first?.text).toContain('09:00');
    expect(first?.text).toContain('1️⃣');
    expect(first?.text).toContain('2️⃣');
    expect(first?.text).toContain('Confirmar');
    expect(first?.text).toContain('Reagendar');

    const again = decideReminder(
      input({ reminder24hSentAt: NOW }),
    );
    expect(again).toBeNull();
  });

  it('uses the 2h window when the start is within two hours', () => {
    const decision = decideReminder(input({ startsAt: NOW.plus({ minutes: 90 }) }));
    expect(decision?.kind).toBe('2h');
    expect(decision?.text).toContain('11:30');

    const again = decideReminder(
      input({
        startsAt: NOW.plus({ minutes: 90 }),
        reminder2hSentAt: NOW,
      }),
    );
    expect(again).toBeNull();
  });

  it('returns nothing outside the window', () => {
    expect(decideReminder(input({ startsAt: NOW.plus({ hours: 30 }) }))).toBeNull();
    expect(decideReminder(input({ startsAt: NOW.minus({ hours: 1 }) }))).toBeNull();
  });

  it('keeps the two-hour boundary on the nearer reminder', () => {
    expect(decideReminder(input({ startsAt: NOW.plus({ hours: 2 }) }))?.kind).toBe('2h');
    expect(decideReminder(input({ startsAt: NOW.plus({ hours: 24 }) }))?.kind).toBe('24h');
  });
});
