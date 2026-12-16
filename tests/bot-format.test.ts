import { describe, expect, it } from 'vitest';
import {
  HINT_BACK_HERE,
  HINT_BACK_HOME,
  bold,
  formatMoney,
  optionLabel,
  escapeWa,
  italic,
  lines,
  optionEmoji,
  title,
} from '../src/bot/format.js';

describe('bot format helpers', () => {
  it('escapes WhatsApp markup characters', () => {
    expect(escapeWa('Corte *especial*_promo~')).toBe('Corte especialpromo');
  });

  it('wraps safe text in bold and italic', () => {
    expect(bold('Catálogo')).toBe('*Catálogo*');
    expect(italic('en un momento')).toBe('_en un momento_');
    expect(title('Horario')).toBe('*Horario*');
  });

  it('escapes interpolated values before wrapping', () => {
    expect(bold('Corte *VIP*')).toBe('*Corte VIP*');
    expect(italic('hola_mundo')).toBe('_holamundo_');
  });

  it('returns empty string for empty markup wrappers', () => {
    expect(bold('')).toBe('');
    expect(italic('***')).toBe('');
  });

  it('maps option numbers to keycap emojis', () => {
    expect(optionEmoji(0)).toBe('0️⃣');
    expect(optionEmoji(1)).toBe('1️⃣');
    expect(optionEmoji(10)).toBe('🔟');
    expect(optionEmoji(12)).toBe('1️⃣2️⃣');
  });

  it('keeps shared hints consistent', () => {
    expect(HINT_BACK_HOME).toContain('0️⃣');
    expect(HINT_BACK_HOME).toContain('*menú*');
    expect(HINT_BACK_HERE).toContain('0️⃣');
    expect(optionLabel(1)).toBe('1️⃣');
    expect(optionLabel(10)).toBe('10.');
    expect(optionLabel(12)).toBe('12.');
    expect(formatMoney('250.00')).toBe('$250');
    expect(formatMoney('180.50')).toBe('$180.50');
  });

  it('joins non-empty lines', () => {
    expect(lines('a', '', 'b', false, null, undefined, 'c')).toBe('a\n\nb\nc');
  });
});
