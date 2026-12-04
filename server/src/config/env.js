import 'dotenv/config';

const isProd = process.env.NODE_ENV === 'production';
const isTest = process.env.NODE_ENV === 'test';

const DEV_ACCESS = 'change-me-access-secret-at-least-32-chars';
const DEV_REFRESH = 'change-me-refresh-secret-at-least-32-chars';

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd,
  isTest,
  port: Number(process.env.PORT) || 5000,
  mongoUri: process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/medicore_hms',
  jwtAccessSecret: process.env.JWT_ACCESS_SECRET || DEV_ACCESS,
  jwtRefreshSecret: process.env.JWT_REFRESH_SECRET || DEV_REFRESH,
  accessTtl: process.env.ACCESS_TOKEN_TTL || '15m',
  refreshTtlDays: Number(process.env.REFRESH_TOKEN_TTL_DAYS) || 7,
  // Number of reverse-proxy hops in front of the app (used for the real client IP / rate limiting)
  trustProxy: Number(process.env.TRUST_PROXY ?? 1),
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  tzOffsetMinutes: Number(process.env.HOSPITAL_TZ_OFFSET_MINUTES ?? 330),
  auditRetentionDays: Number(process.env.AUDIT_RETENTION_DAYS ?? 365),
  seedPassword: process.env.SEED_PASSWORD || 'Medicore@123',
};

if (isProd) {
  const weak =
    env.jwtAccessSecret === DEV_ACCESS ||
    env.jwtRefreshSecret === DEV_REFRESH ||
    env.jwtAccessSecret.length < 32 ||
    env.jwtRefreshSecret.length < 32;
  if (weak) {
    throw new Error('Refusing to start in production with default/weak JWT secrets. Set JWT_ACCESS_SECRET and JWT_REFRESH_SECRET (>=32 chars).');
  }
}
