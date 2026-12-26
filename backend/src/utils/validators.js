const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function createValidationError(message) {
  const err = new Error(message);
  err.statusCode = 400;
  return err;
}

function parsePositiveInt(value, fieldName) {
  const num = Number(value);
  if (!Number.isInteger(num) || num <= 0) {
    throw createValidationError(`${fieldName} must be a positive integer.`);
  }
  return num;
}

function validateVisitorName(rawName) {
  if (typeof rawName !== 'string') {
    throw createValidationError('Visitor name is required.');
  }
  const cleaned = rawName.trim().replace(/\s+/g, ' ');
  if (cleaned.length < 2) {
    throw createValidationError('Visitor name must be at least 2 characters.');
  }
  if (cleaned.length > 80) {
    throw createValidationError('Visitor name must be 80 characters or fewer.');
  }
  return cleaned;
}

function validateUuid(value, fieldName = 'ID') {
  if (typeof value !== 'string' || !UUID_REGEX.test(value.trim())) {
    throw createValidationError(`Invalid ${fieldName} format.`);
  }
  return value.trim().toLowerCase();
}

function validateEmail(rawEmail) {
  if (typeof rawEmail !== 'string') {
    throw createValidationError('Email is required.');
  }
  const cleaned = rawEmail.trim().toLowerCase();
  if (!EMAIL_REGEX.test(cleaned) || cleaned.length > 160) {
    throw createValidationError('Please enter a valid email address.');
  }
  return cleaned;
}

function validatePassword(rawPassword) {
  if (typeof rawPassword !== 'string' || rawPassword.length < 6) {
    throw createValidationError('Password must be at least 6 characters.');
  }
  if (rawPassword.length > 128) {
    throw createValidationError('Password is too long.');
  }
  return rawPassword;
}

function parseReportDays(rawDays) {
  if (rawDays === undefined || rawDays === '') return 7;
  const num = Number(rawDays);
  if (!Number.isInteger(num) || num < 1 || num > 90) {
    throw createValidationError('days must be an integer between 1 and 90.');
  }
  return num;
}

module.exports = {
  createValidationError,
  parsePositiveInt,
  validateVisitorName,
  validateUuid,
  validateEmail,
  validatePassword,
  parseReportDays
};
