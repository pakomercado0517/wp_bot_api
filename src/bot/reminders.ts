import { DateTime } from 'luxon';
import {
  HINT_PICK_NUMBER_BACK,
  bold,
  lines,
  optionEmoji,
} from './format.js';

export type ReminderKind = '24h' | '2h';

export type ReminderDecision = {
  kind: ReminderKind;
  text: string;
};

export type ReminderInput = {
  startsAt: DateTime;
  timezone: string;
  customerName: string | null;
  serviceName: string;
  reminder24hSentAt: DateTime | null;
  reminder2hSentAt: DateTime | null;
  now: DateTime;
};

const WEEKDAY_LABELS = [
  'Domingo',
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
] as const;

function formatWhen(startsAt: DateTime, timezone: string): string {
  const local = startsAt.setZone(timezone);
  if (!local.isValid) {
    return startsAt.toUTC().toISO() ?? '';
  }
  const date = local.toISODate();
  if (date === null) {
    return startsAt.toUTC().toISO() ?? '';
  }
  const weekday = WEEKDAY_LABELS[local.weekday === 7 ? 0 : local.weekday] ?? date;
  return `${weekday} ${local.toFormat('dd/MM')} a las ${local.toFormat('HH:mm')}`;
}

function buildReminderText(input: ReminderInput): string {
  const when = formatWhen(input.startsAt, input.timezone);
  const service = bold(input.serviceName);
  const name = input.customerName?.trim() ?? '';
  const greeting =
    name.length > 0
      ? `Hola ${bold(name)}, te recordamos tu cita de ${service}, ${when}.`
      : `Te recordamos tu cita de ${service}, ${when}.`;

  return lines(
    greeting,
    '',
    `${optionEmoji(1)} Confirmar`,
    `${optionEmoji(2)} Reagendar`,
    '',
    HINT_PICK_NUMBER_BACK,
  );
}

/** Ventana de recuperación: 2 h incluye el borde; 24 h es lo que queda hasta un día. */
export function decideReminder(input: ReminderInput): ReminderDecision | null {
  const start = input.startsAt.toUTC();
  const now = input.now.toUTC();
  if (!start.isValid || !now.isValid) {
    return null;
  }

  const startMs = start.toMillis();
  const nowMs = now.toMillis();
  if (startMs <= nowMs) {
    return null;
  }

  const twoHoursMs = now.plus({ hours: 2 }).toMillis();
  const dayMs = now.plus({ hours: 24 }).toMillis();

  let kind: ReminderKind;
  if (startMs <= twoHoursMs) {
    if (input.reminder2hSentAt !== null) {
      return null;
    }
    kind = '2h';
  } else if (startMs <= dayMs) {
    if (input.reminder24hSentAt !== null) {
      return null;
    }
    kind = '24h';
  } else {
    return null;
  }

  return { kind, text: buildReminderText(input) };
}
