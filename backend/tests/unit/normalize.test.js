const {
  normalizePhone,
  normalizeEmail,
  normalizeContact,
} = require('../../src/utils/normalize');

describe('Unit: Contact Normalization Utilities', () => {
  test('normalizePhone strips formatting, leading 0, and applies DEFAULT_COUNTRY_CODE=91', () => {
    expect(normalizePhone(' 98765 43210 ')).toBe('919876543210');
    expect(normalizePhone('098765-43210')).toBe('919876543210');
    expect(normalizePhone('+91 (98765) 43210')).toBe('919876543210');
    expect(normalizePhone('+1 (415) 555-2671')).toBe('14155552671');
    expect(normalizePhone('   ')).toBeNull();
    expect(normalizePhone(null)).toBeNull();
  });

  test('normalizePhone rejects unsupported or malformed phone numbers', () => {
    expect(() => normalizePhone('12345')).toThrow(/10 and 15/);
    expect(() => normalizePhone('98765abc10')).toThrow(/valid phone number/);
    expect(() => normalizePhone('0000000000')).toThrow(/10 and 15/);
    expect(() => normalizePhone('98+76543210')).toThrow(/valid phone number/);
  });

  test('normalizeEmail trims, lowercases, handles blank as null, and rejects invalid emails', () => {
    expect(normalizeEmail('  Priya.Sharma@Example.COM  ')).toBe('priya.sharma@example.com');
    expect(normalizeEmail('   ')).toBeNull();
    expect(normalizeEmail(null)).toBeNull();
    expect(() => normalizeEmail('not-an-email')).toThrow(/valid email address/);
  });

  test('normalizeContact requires at least one valid contact identifier', () => {
    expect(normalizeContact({ phone: '9876543210', email: '' })).toEqual({
      phone: '9876543210',
      normalizedPhone: '919876543210',
      email: null,
      normalizedEmail: null,
    });

    expect(normalizeContact({ phone: '', email: 'Arjun@Example.com' })).toEqual({
      phone: null,
      normalizedPhone: null,
      email: 'Arjun@Example.com',
      normalizedEmail: 'arjun@example.com',
    });

    expect(() => normalizeContact({ phone: '   ', email: '' })).toThrow(
      /At least one valid contact identifier/
    );
  });
});
