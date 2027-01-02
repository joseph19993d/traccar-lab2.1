import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config({ path: path.resolve(process.cwd(), '../.env') });

export type TraccarMode = 'simulator' | 'hybrid' | 'live';

/**
 * Configuración centralizada leída desde variables de entorno.
 * Incluye valores por defecto seguros para desarrollo local inmediato.
 */
export const env = {
  PORT: Number(process.env.PORT || 4000),
  NODE_ENV: process.env.NODE_ENV || 'development',
  CORS_ORIGIN: process.env.CORS_ORIGIN || '*',
  PUBLIC_URL: (process.env.PUBLIC_URL || '').replace(/\/+$/, ''),

  JWT_SECRET: process.env.JWT_SECRET || 'mototrack_dev_access_secret_2026',
  JWT_REFRESH_SECRET: process.env.JWT_REFRESH_SECRET || 'mototrack_dev_refresh_secret_2026',
  JWT_ACCESS_EXPIRES_IN: process.env.JWT_ACCESS_EXPIRES_IN || '12h',
  JWT_REFRESH_EXPIRES_IN: process.env.JWT_REFRESH_EXPIRES_IN || '30d',

  DB_PATH: process.env.DB_PATH || './data/mototrack.sqlite',
  DATABASE_URL: (process.env.DATABASE_URL || '').trim(),
  DATABASE_SSL: String(process.env.DATABASE_SSL || 'false').toLowerCase() === 'true',

  TRACCAR_MODE: (process.env.TRACCAR_MODE || 'simulator') as TraccarMode,
  TRACCAR_URL: (process.env.TRACCAR_URL || 'http://161.97.138.93:8082').replace(/\/+$/, ''),
  TRACCAR_TOKEN: process.env.TRACCAR_TOKEN || '',
  TRACCAR_EMAIL: process.env.TRACCAR_EMAIL || '',
  TRACCAR_PASSWORD: process.env.TRACCAR_PASSWORD || '',
  TRACCAR_WEBHOOK_SECRET: (process.env.TRACCAR_WEBHOOK_SECRET || '').trim(),
  N8N_WEBHOOK_SECRET: (process.env.N8N_WEBHOOK_SECRET || '').trim(),
  BILLING_CURRENCY: (process.env.BILLING_CURRENCY || 'COP').trim().toUpperCase(),
  PICO_PLACA_API_URL: (process.env.PICO_PLACA_API_URL || '').trim(),
  PICO_PLACA_API_KEY: (process.env.PICO_PLACA_API_KEY || '').trim(),
  TRACCAR_SYNC_ENABLED: String(process.env.TRACCAR_SYNC_ENABLED || 'true').toLowerCase() !== 'false',
  TRACCAR_SYNC_INTERVAL_MS: Number(process.env.TRACCAR_SYNC_INTERVAL_MS || 15000),

  GT06_ENABLED: String(process.env.GT06_ENABLED || 'true').toLowerCase() !== 'false',
  GT06_PORT: Number(process.env.GT06_PORT || 5023),

  SIMULATOR_AUTO_START: String(process.env.SIMULATOR_AUTO_START || 'false').toLowerCase() === 'true',
  SIMULATOR_INTERVAL_MS: Number(process.env.SIMULATOR_INTERVAL_MS || 5000),

  GEOCODER_ENABLED: String(process.env.GEOCODER_ENABLED || 'true').toLowerCase() !== 'false',
  GEOCODER_USER_AGENT: process.env.GEOCODER_USER_AGENT || 'MotoTrackGPS/1.0 (self-hosted)',

  SCHEDULER_ENABLED: String(process.env.SCHEDULER_ENABLED || 'true').toLowerCase() !== 'false',
  SCHEDULER_INTERVAL_MS: Number(process.env.SCHEDULER_INTERVAL_MS || 30000),

  SHOW_DEMO_ACCOUNTS: String(process.env.SHOW_DEMO_ACCOUNTS || 'true').toLowerCase() !== 'false',
  ALLOW_CLIENT_SANDBOX: String(process.env.ALLOW_CLIENT_SANDBOX || 'true').toLowerCase() !== 'false',
};
