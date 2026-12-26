const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

function getRequired(name) {
  const value = process.env[name];
  if (!value || !value.trim()) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value.trim();
}

const allowedOrigins = (process.env.FRONTEND_URL || 'http://localhost:5173')
  .split(',')
  .map((origin) => origin.trim().replace(/\/+$/, ''))
  .filter(Boolean);

const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProduction: process.env.NODE_ENV === 'production',
  port: Number.parseInt(process.env.PORT || '5000', 10),
  databaseUrl: getRequired('DATABASE_URL'),
  databaseSsl: process.env.DATABASE_SSL === 'true',
  jwtSecret: getRequired('JWT_SECRET'),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '12h',
  allowedOrigins,
  appTimezone: process.env.APP_TIMEZONE || 'UTC'
};

if (!Number.isInteger(env.port) || env.port <= 0) {
  throw new Error('PORT must be a positive integer');
}

module.exports = env;
