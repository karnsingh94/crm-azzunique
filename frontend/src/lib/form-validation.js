/**
 * Shared client-side input sanitizers and validators for CRM, Sales, Products,
 * Team, Settings, and Admin forms. (Email fields are intentionally left untouched.)
 */

export const PERSON_NAME_PATTERN = /^[\p{L}\p{M}][\p{L}\p{M}\s.'’-]*$/u;
export const MOBILE_10_PATTERN = /^[6-9]\d{9}$/;
export const PINCODE_6_PATTERN = /^[1-9]\d{5}$/;
export const GSTIN_PATTERN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
export const PAN_PATTERN = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
export const IFSC_PATTERN = /^[A-Z]{4}0[A-Z0-9]{6}$/;

/**
 * Keep only digits and cap at 10 characters for Indian mobile / WhatsApp numbers.
 */
export function sanitizePhone10(value) {
  return String(value ?? '').replace(/\D/g, '').slice(0, 10);
}

export function isValidPhone10(value) {
  return MOBILE_10_PATTERN.test(String(value ?? '').trim());
}

/**
 * Keep only letters (Unicode), spaces, periods, apostrophes, and hyphens.
 * Prevents numbers/special symbols in person/contact name inputs.
 */
export function sanitizePersonName(value, maxLength = 100) {
  return String(value ?? '')
    .replace(/[^\p{L}\p{M}\s.'’-]/gu, '')
    .slice(0, maxLength);
}

export function isValidPersonName(value) {
  const trimmed = String(value ?? '').trim();
  return trimmed.length >= 2 && trimmed.length <= 100 && PERSON_NAME_PATTERN.test(trimmed);
}

/**
 * Keep only positive integer digits (e.g. quantity, stock, days, pincode).
 */
export function sanitizeInteger(value, maxDigits = 10) {
  return String(value ?? '').replace(/\D/g, '').slice(0, maxDigits);
}

/**
 * Keep only non-negative decimal numbers (e.g. price, amount, deal value, tax %).
 */
export function sanitizeDecimal(value, maxDecimals = 2, maxDigits = 12) {
  const raw = String(value ?? '').replace(/[^\d.]/g, '');
  const parts = raw.split('.');
  const intPart = (parts[0] || '').slice(0, maxDigits);
  if (parts.length === 1) return intPart;
  const decPart = parts.slice(1).join('').slice(0, maxDecimals);
  return `${intPart}.${decPart}`;
}

export function sanitizePincode(value) {
  return sanitizeInteger(value, 6);
}

export function isValidPincode(value) {
  return PINCODE_6_PATTERN.test(String(value ?? '').trim());
}

export function sanitizeGstin(value) {
  return String(value ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 15);
}

export function isValidGstin(value) {
  return GSTIN_PATTERN.test(String(value ?? '').trim().toUpperCase());
}

export function sanitizePan(value) {
  return String(value ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
}

export function isValidPan(value) {
  return PAN_PATTERN.test(String(value ?? '').trim().toUpperCase());
}

export function sanitizeIfsc(value) {
  return String(value ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 11);
}

export function isValidIfsc(value) {
  return IFSC_PATTERN.test(String(value ?? '').trim().toUpperCase());
}

