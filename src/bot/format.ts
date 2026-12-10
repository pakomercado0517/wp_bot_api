/**
 * Formato de texto WhatsApp para respuestas del bot.
 *
 * Guía de estilo:
 * - Numeración de opciones con emojis (`optionEmoji`), no dígitos de texto.
 * - Negrita (`bold`): títulos de sección, nombres (negocio, producto, staff) y la palabra `menú`.
 * - Cursiva (`italic`): matices cortos (p. ej. una línea secundaria), no párrafos enteros.
 * - No envolver fechas/horas ni párrafos completos en negrita.
 * - Datos de negocio/cliente que se ponen en negrita/cursiva pasan por `escapeWa`
 *   para que un `*` o `_` en el nombre no rompa el markup.
 * - El menú usa el nombre del negocio en negrita; no repetirlo en un segundo renglón.
 * - Evitar paredes de negrita y Markdown de GitHub (`**`, `#`).
 * - El cliente sigue respondiendo con dígitos normales (`1`, `0`); los emojis son solo visuales.
 */

const WA_MARKUP_CHARS = /[*_~`]/g;

const DIGIT_EMOJI = [
  '0️⃣',
  '1️⃣',
  '2️⃣',
  '3️⃣',
  '4️⃣',
  '5️⃣',
  '6️⃣',
  '7️⃣',
  '8️⃣',
  '9️⃣',
] as const;

/** Numeración visual de opciones (0–10 y compuestos para >10). */
export function optionEmoji(n: number): string {
  if (!Number.isInteger(n) || n < 0) {
    return String(n);
  }
  if (n === 10) {
    return '🔟';
  }
  if (n <= 9) {
    return DIGIT_EMOJI[n]!;
  }
  return String(n)
    .split('')
    .map((digit) => DIGIT_EMOJI[Number(digit)]!)
    .join('');
}

/** Quita marcadores de formato para interpolar valores sin romper el markup. */
export function escapeWa(text: string): string {
  return text.replace(WA_MARKUP_CHARS, '');
}

export function bold(text: string): string {
  const safe = escapeWa(text);
  if (safe.length === 0) {
    return '';
  }
  return `*${safe}*`;
}

export function italic(text: string): string {
  const safe = escapeWa(text);
  if (safe.length === 0) {
    return '';
  }
  return `_${safe}_`;
}

export function title(text: string): string {
  return bold(text);
}

export const HINT_BACK_HERE = `_Escribe ${optionEmoji(0)} o ${bold('menú')} en cualquier momento para volver aquí._`;

export const HINT_BACK_HOME = `Escribe ${optionEmoji(0)} o ${bold('menú')} para volver al inicio.`;

export const HINT_CATALOG_CTA = `¿Listo para reservar? Responde ${optionEmoji(1)} para agendar cita o ${optionEmoji(0)} para volver al menú.`;

export const HINT_PICK_NUMBER = `Escribe el número. ${optionEmoji(0)} o ${bold('menú')} para cancelar.`;

export const HINT_PICK_SERVICE = `Escribe el número del servicio. ${optionEmoji(0)} o ${bold('menú')} para cancelar.`;

export const HINT_PICK_DAY = `Escribe el número del día. ${optionEmoji(0)} o ${bold('menú')} para cancelar.`;

export const HINT_CANCEL_ONLY = `${optionEmoji(0)} o ${bold('menú')} para cancelar.`;

export const HINT_BACK_STEP = `Escribe ${optionEmoji(0)} o ${bold('menú')} para volver.`;

export const HINT_PICK_NUMBER_BACK = `Escribe el número. ${optionEmoji(0)} o ${bold('menú')} para volver.`;

export const HINT_PICK_DAY_BACK = `Escribe el número del día. ${optionEmoji(0)} o ${bold('menú')} para volver.`;

export function lines(...parts: Array<string | false | null | undefined>): string {
  return parts.filter((part): part is string => typeof part === 'string').join('\n');
}
