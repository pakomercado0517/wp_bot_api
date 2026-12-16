/**
 * Formato de texto WhatsApp para respuestas del bot.
 *
 * Guía de estilo:
 * - Las opciones del 0 al 9 usan emoji (`optionLabel`).
 * - Del 10 en adelante el número va en texto (`10.`, `11.`) para no armar `1️⃣1️⃣`.
 * - Negrita (`bold`): títulos de sección, nombres (negocio, producto, staff) y la palabra `menú`.
 * - Cursiva (`italic`): matices cortos (p. ej. una línea secundaria), no párrafos enteros.
 * - No envolver fechas/horas ni párrafos completos en negrita.
 * - Datos de negocio/cliente que se ponen en negrita/cursiva pasan por `escapeWa`
 *   para que un `*` o `_` en el nombre no rompa el markup.
 * - El menú usa el saludo del negocio; no lo envuelve en negrita.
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

/** Numeración visual de opciones cortas (0–9 y compuestos para >9). */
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

/** Emoji del 0 al 9. Del 10 en adelante, `10.` `11.` */
export function optionLabel(n: number): string {
  if (Number.isInteger(n) && n >= 0 && n <= 9) {
    return optionEmoji(n);
  }
  return `${n}.`;
}

/** `$250` si los centavos son cero; `$250.50` si no. */
export function formatMoney(price: string): string {
  const match = /^(\d+)\.(\d{2})$/.exec(price.trim());
  if (match === null) {
    return `$${escapeWa(price)}`;
  }
  if (match[2] === '00') {
    return `$${match[1]}`;
  }
  return `$${match[1]}.${match[2]}`;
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

export const NUMERIC_MODE_LINE =
  'Por ahora responde solo con un número. El texto libre no lo interpreto.';

export const MENU_FREE_TEXT = `Por ahora solo uso los números del menú. ${optionLabel(1)} agenda, ${optionLabel(2)} catálogo, ${optionLabel(3)} horario, ${optionLabel(4)} una persona, ${optionLabel(5)} tus citas. ${optionLabel(0)} o menú muestra la lista.`;

export const HINT_SEE_OPTIONS = `Escribe 0 o ${bold('menú')} si quieres ver las opciones.`;

export const HINT_BACK_HERE = `_Escribe ${optionEmoji(0)} o ${bold('menú')} en cualquier momento para volver aquí._`;

export const HINT_BACK_HOME = `Escribe ${optionEmoji(0)} o ${bold('menú')} para volver al inicio.`;

export const HINT_PICK_NUMBER = `Escribe el número. ${optionEmoji(0)} o ${bold('menú')} para cancelar.`;

export const HINT_PICK_SERVICE = `Escribe el número del servicio. ${optionEmoji(0)} o ${bold('menú')} para cancelar.`;

export const HINT_PICK_DAY = `Escribe el número del día. ${optionEmoji(0)} o ${bold('menú')} para cancelar.`;

export const HINT_CANCEL_ONLY = `${optionEmoji(0)} o ${bold('menú')} para cancelar.`;

export const HINT_BACK_STEP = `Escribe ${optionEmoji(0)} o ${bold('menú')} para volver.`;

export const HINT_PICK_NUMBER_BACK = `Escribe el número. ${optionEmoji(0)} o ${bold('menú')} para volver.`;

export const HINT_PICK_DAY_BACK = `Escribe el número del día. ${optionEmoji(0)} o ${bold('menú')} para volver.`;

export function invalidRange(max: number): string {
  if (max < 1) {
    return `Escribe 0 o ${bold('menú')} para volver.`;
  }
  return `Escribe un número del 1 al ${max}. 0 o ${bold('menú')} para volver.`;
}

export function lines(...parts: Array<string | false | null | undefined>): string {
  return parts.filter((part): part is string => typeof part === 'string').join('\n');
}
