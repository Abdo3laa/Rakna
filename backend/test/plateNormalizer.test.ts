import { describe, it, expect } from 'vitest';
import { normalizePlate } from '../src/utils/plateNormalizer.js';

describe('normalizePlate (pure logic)', () => {
  it('returns null for null/undefined input', () => {
    expect(normalizePlate(null)).toBeNull();
    // @ts-expect-error: undefined input
    expect(normalizePlate(undefined)).toBeNull();
  });

  it('returns raw string when ASCII character present', () => {
    expect(normalizePlate('ABC123')).toBe('ABC123');
    expect(normalizePlate(' ر ص ')).toBe(' ر ص '); // contains ASCII spaces
  });

  it('normalizes Arabic plate with Arabic-Indic digits', () => {
    // entirely non-ASCII input: letters+Arabic-Indic digits
    const input = 'رص١٢٣';
    const out = normalizePlate(input);
    expect(out).toBe('ر ص ١٢٣');
  });

  it('returns null when only digits or only letters present', () => {
    expect(normalizePlate('١٢٣')).toBeNull();
    expect(normalizePlate('رص')).toBeNull();
  });
});
