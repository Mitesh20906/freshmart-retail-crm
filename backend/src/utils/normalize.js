const { z } = require('zod');
const AppError = require('./AppError');

const emailValidator = z.email();

function normalizePhone(rawPhone, defaultCountryCode = process.env.DEFAULT_COUNTRY_CODE || '91') {
  if (rawPhone === undefined || rawPhone === null) {
    return null;
  }

  const trimmed = String(rawPhone).trim();
  if (!trimmed) {
    return null;
  }

  // Strip common formatting characters: spaces, dashes, parentheses, dots
  const strippedFormatting = trimmed.replace(/[\s\-().]/g, '');

  // Allow only an optional leading '+' followed by digits
  if (!/^\+?\d+$/.test(strippedFormatting)) {
    throw new AppError('Please provide a valid phone number.', 400);
  }

  const hasLeadingPlus = strippedFormatting.startsWith('+');
  let digits = hasLeadingPlus ? strippedFormatting.slice(1) : strippedFormatting;

  // Handle common local 11-digit format starting with 0 (e.g. 09876543210 -> 9876543210)
  if (!hasLeadingPlus && digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }

  if (/^0+$/.test(digits)) {
    throw new AppError('Phone number must contain between 10 and 15 valid digits.', 400);
  }

  // Prepend default country code for 10-digit local numbers when no '+' was specified
  const cleanCountryCode = String(defaultCountryCode || '').replace(/\D/g, '');
  if (!hasLeadingPlus && digits.length === 10 && cleanCountryCode) {
    digits = `${cleanCountryCode}${digits}`;
  }

  if (digits.length < 10 || digits.length > 15) {
    throw new AppError('Phone number must contain between 10 and 15 valid digits.', 400);
  }

  return digits;
}

function normalizeEmail(rawEmail) {
  if (rawEmail === undefined || rawEmail === null) {
    return null;
  }

  const trimmed = String(rawEmail).trim();
  if (!trimmed) {
    return null;
  }

  const normalized = trimmed.toLowerCase();
  const parsed = emailValidator.safeParse(normalized);
  if (!parsed.success) {
    throw new AppError('Please provide a valid email address.', 400);
  }

  return parsed.data;
}

function normalizeContact({ phone, email }, defaultCountryCode) {
  const normalizedPhone = normalizePhone(phone, defaultCountryCode);
  const normalizedEmail = normalizeEmail(email);

  if (!normalizedPhone && !normalizedEmail) {
    throw new AppError(
      'At least one valid contact identifier (phone or email) is required.',
      400
    );
  }

  return {
    phone: phone && String(phone).trim() ? String(phone).trim() : null,
    normalizedPhone,
    email: email && String(email).trim() ? String(email).trim() : null,
    normalizedEmail,
  };
}

module.exports = {
  normalizePhone,
  normalizeEmail,
  normalizeContact,
};
