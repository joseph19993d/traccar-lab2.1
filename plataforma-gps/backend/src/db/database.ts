import fs from 'fs';
import path from 'path';
import { Pool, types } from 'pg';
import initSqlJs, { Database as SqlJsDatabase, SqlValue } from 'sql.js';

// Convertir BIGINT (COUNT(*)) y NUMERIC de PostgreSQL a number para paridad exacta con SQLite
types.setTypeParser(20, (val: string) => parseInt(val, 10));
types.setTypeParser(1700, (val: string) => parseFloat(val));

export type DbEngine = 'sqlite' | 'postgres';
export type SqlParam = string | number | null | Uint8Array;

export interface DbInitOptions {
  dbPath?: string;
  databaseUrl?: string;
  databaseSsl?: boolean;
}

/**
 * Convierte placeholders '?' a '$1, $2, ...' para PostgreSQL,
 * ignorando cualquier '?' dentro de literales de texto entre comillas simples ('...').
 * Si appendReturningId es true y es una sentencia INSERT INTO sin RETURNING, añade ' RETURNING id'.
 */
export function translateSqlForPostgres(sql: string, appendReturningId = false): string {
  let paramIndex = 0;
  let inSingleQuote = false;
  let result = '';

  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'") {
      result += ch;
      if (inSingleQuote && sql[i + 1] === "'") {
        // Comilla simple escapada ('')
        result += "'";
        i += 1;
      } else {
        inSingleQuote = !inSingleQuote;
      }
      continue;
    }

    if (ch === '?' && !inSingleQuote) {
      paramIndex += 1;
      result += `$${paramIndex}`;
      continue;
    }

    result += ch;
  }

  if (appendReturningId) {
    const trimmed = result.trim().replace(/;+\s*$/, '');
    if (/^INSERT\s+INTO\b/i.test(trimmed) && !/\bRETURNING\b/i.test(trimmed)) {
      return `${trimmed} RETURNING id`;
    }
    return trimmed;
  }

  return result;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Capa de base de datos dual:
 *  - PostgreSQL externo (cuando se define DATABASE_URL, ideal para Dokploy con BD separada)
 *  - SQLite via sql.js (WebAssembly puro, cero addons nativos, para local y tests ":memory:")
 */
export class AppDatabase {
  private engine: DbEngine = 'sqlite';
  private db: SqlJsDatabase | null = null;
  private pool: Pool | null = null;
  private filePath: string | null = null;
  private isMemory = false;

  getEngine(): DbEngine {
    return this.engine;
  }

  async init(dbPathOrOptions: string | DbInitOptions = './data/mototrack.sqlite'): Promise<void> {
    let dbPath = './data/mototrack.sqlite';
    let databaseUrl = '';
    let databaseSsl = false;

    if (typeof dbPathOrOptions === 'string') {
      if (dbPathOrOptions === ':memory:') {
        dbPath = ':memory:';
      } else if (/^postgres(ql)?:\/\//i.test(dbPathOrOptions.trim())) {
        databaseUrl = dbPathOrOptions.trim();
      } else {
        dbPath = dbPathOrOptions;
      }
    } else {
      dbPath = dbPathOrOptions.dbPath || './data/mototrack.sqlite';
      databaseUrl = (dbPathOrOptions.databaseUrl || '').trim();
      databaseSsl = Boolean(dbPathOrOptions.databaseSsl);
    }

    // Los tests unitarios pasan ":memory:" y siempre usan SQLite aislado
    if (dbPath === ':memory:') {
      this.engine = 'sqlite';
      this.isMemory = true;
      this.filePath = null;
      const SQL = await initSqlJs();
      this.db = new SQL.Database();
      this.db.run('PRAGMA foreign_keys = ON;');
      this.createSqliteSchema();
      this.ensureSqliteMigrations();
      return;
    }

    if (databaseUrl) {
      this.engine = 'postgres';
      this.pool = new Pool({
        connectionString: databaseUrl,
        ssl: databaseSsl ? { rejectUnauthorized: false } : undefined,
        max: 15,
        idleTimeoutMillis: 30000,
      });

      // Reintentar conexión en frío (útil cuando Dokploy levanta BD y backend al tiempo)
      let lastErr: unknown;
      for (let attempt = 1; attempt <= 5; attempt++) {
        try {
          await this.pool.query('SELECT 1');
          lastErr = undefined;
          break;
        } catch (err) {
          lastErr = err;
          if (attempt < 5) {
            console.warn(
              `[DB] Esperando PostgreSQL (intento ${attempt}/5)... ${(err as Error).message}`
            );
            await sleep(1500);
          }
        }
      }
      if (lastErr) {
        await this.pool.end().catch(() => {});
        this.pool = null;
        throw lastErr;
      }

      await this.createPostgresSchema();
      await this.ensurePostgresMigrations();
      return;
    }

    // Modo SQLite en disco
    this.engine = 'sqlite';
    this.isMemory = false;
    this.filePath = path.resolve(dbPath);
    const SQL = await initSqlJs();
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    if (fs.existsSync(this.filePath)) {
      const buffer = fs.readFileSync(this.filePath);
      this.db = new SQL.Database(buffer);
    } else {
      this.db = new SQL.Database();
    }

    this.db.run('PRAGMA foreign_keys = ON;');
    this.createSqliteSchema();
    this.ensureSqliteMigrations();
    this.persist();
  }

  private async createPostgresSchema(): Promise<void> {
    if (!this.pool) throw new Error('PostgreSQL pool no inicializado');
    const statements = [
      `CREATE TABLE IF NOT EXISTS companies (
        id SERIAL PRIMARY KEY,
        name TEXT NOT NULL UNIQUE,
        tax_id TEXT,
        max_vehicles INTEGER NOT NULL DEFAULT 50,
        contact_email TEXT,
        phone TEXT,
        active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        company_id INTEGER REFERENCES companies(id) ON DELETE SET NULL,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'client' CHECK (role IN ('admin', 'client')),
        phone TEXT,
        timezone TEXT NOT NULL DEFAULT 'America/Bogota',
        active INTEGER NOT NULL DEFAULT 1,
        avatar_data TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS devices (
        id SERIAL PRIMARY KEY,
        owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        company_id INTEGER REFERENCES companies(id) ON DELETE SET NULL,
        traccar_device_id INTEGER,
        unique_id TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        plate TEXT,
        brand TEXT,
        model TEXT,
        vehicle_type TEXT NOT NULL DEFAULT 'moto' CHECK (vehicle_type IN ('moto', 'car', 'truck')),
        icon_key TEXT NOT NULL DEFAULT 'moto_urban',
        icon_color TEXT,
        photo_data TEXT,
        plan_name TEXT,
        expires_at TEXT,
        monthly_fee DOUBLE PRECISION NOT NULL DEFAULT 0,
        billing_status TEXT NOT NULL DEFAULT 'paid',
        billing_action TEXT NOT NULL DEFAULT 'warn_only',
        billing_note TEXT,
        last_reminder_at TEXT,
        status TEXT NOT NULL DEFAULT 'offline' CHECK (status IN ('online', 'offline')),
        engine_locked INTEGER NOT NULL DEFAULT 0,
        pending_lock INTEGER NOT NULL DEFAULT 0,
        speed_limit_kmh DOUBLE PRECISION NOT NULL DEFAULT 80,
        geofence_lat DOUBLE PRECISION,
        geofence_lng DOUBLE PRECISION,
        geofence_radius_m DOUBLE PRECISION,
        last_lat DOUBLE PRECISION,
        last_lng DOUBLE PRECISION,
        last_speed_kmh DOUBLE PRECISION NOT NULL DEFAULT 0,
        last_course DOUBLE PRECISION NOT NULL DEFAULT 0,
        last_battery DOUBLE PRECISION NOT NULL DEFAULT 100,
        last_ignition INTEGER NOT NULL DEFAULT 0,
        last_address TEXT,
        last_update TEXT,
        created_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS idx_devices_owner ON devices(owner_id)`,
      `CREATE INDEX IF NOT EXISTS idx_devices_company ON devices(company_id)`,
      `CREATE TABLE IF NOT EXISTS positions (
        id SERIAL PRIMARY KEY,
        device_id INTEGER NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
        lat DOUBLE PRECISION NOT NULL,
        lng DOUBLE PRECISION NOT NULL,
        altitude DOUBLE PRECISION NOT NULL DEFAULT 0,
        speed_kmh DOUBLE PRECISION NOT NULL DEFAULT 0,
        course DOUBLE PRECISION NOT NULL DEFAULT 0,
        battery DOUBLE PRECISION NOT NULL DEFAULT 100,
        ignition INTEGER NOT NULL DEFAULT 0,
        address TEXT,
        recorded_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS idx_positions_device_time ON positions(device_id, recorded_at)`,
      `CREATE TABLE IF NOT EXISTS alarm_rules (
        id SERIAL PRIMARY KEY,
        device_id INTEGER NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
        name TEXT,
        type TEXT NOT NULL CHECK (type IN (
          'overspeed', 'geofence_exit', 'geofence_enter', 'unauthorized_movement',
          'low_battery', 'power_cut', 'sos', 'ignition_on', 'ignition_off',
          'movement_start', 'idle_time', 'offline'
        )),
        enabled INTEGER NOT NULL DEFAULT 1,
        threshold_value DOUBLE PRECISION,
        notify_web INTEGER NOT NULL DEFAULT 1,
        notify_push INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS idx_alarms_device ON alarm_rules(device_id)`,
      `CREATE TABLE IF NOT EXISTS notifications (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        device_id INTEGER NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
        type TEXT NOT NULL,
        severity TEXT NOT NULL DEFAULT 'warning' CHECK (severity IN ('info', 'warning', 'critical')),
        title TEXT NOT NULL,
        message TEXT NOT NULL,
        lat DOUBLE PRECISION,
        lng DOUBLE PRECISION,
        is_read INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, created_at)`,
      `CREATE TABLE IF NOT EXISTS lock_schedules (
        id SERIAL PRIMARY KEY,
        device_id INTEGER NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        lock_time TEXT NOT NULL,
        unlock_time TEXT,
        days_of_week TEXT NOT NULL,
        timezone TEXT NOT NULL DEFAULT 'America/Bogota',
        safe_max_speed_kmh DOUBLE PRECISION NOT NULL DEFAULT 10,
        enabled INTEGER NOT NULL DEFAULT 1,
        last_lock_run_date TEXT,
        last_unlock_run_date TEXT,
        created_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS idx_schedules_device ON lock_schedules(device_id)`,
      `CREATE TABLE IF NOT EXISTS command_logs (
        id SERIAL PRIMARY KEY,
        device_id INTEGER NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
        user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        command_type TEXT NOT NULL CHECK (command_type IN ('engineStop', 'engineResume', 'engineStart', 'custom')),
        source TEXT NOT NULL CHECK (source IN ('manual', 'schedule', 'alarm', 'test')),
        status TEXT NOT NULL CHECK (status IN ('sent', 'queued', 'pending_stop', 'failed')),
        detail TEXT,
        created_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS idx_commands_device ON command_logs(device_id, created_at)`,
      `CREATE TABLE IF NOT EXISTS audit_logs (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        user_name TEXT,
        action TEXT NOT NULL,
        target_type TEXT NOT NULL,
        target_id INTEGER,
        detail TEXT,
        ip_address TEXT,
        created_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at)`,
      `CREATE TABLE IF NOT EXISTS payment_methods (
        id SERIAL PRIMARY KEY,
        name TEXT NOT NULL,
        type TEXT NOT NULL DEFAULT 'transfer',
        account_holder TEXT,
        account_number TEXT,
        instructions TEXT,
        payment_url TEXT,
        enabled INTEGER NOT NULL DEFAULT 1,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS billing_payments (
        id SERIAL PRIMARY KEY,
        device_id INTEGER REFERENCES devices(id) ON DELETE SET NULL,
        user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        device_name TEXT,
        client_name TEXT,
        payment_method_id INTEGER REFERENCES payment_methods(id) ON DELETE SET NULL,
        payment_method_name TEXT,
        amount DOUBLE PRECISION NOT NULL,
        currency TEXT NOT NULL DEFAULT 'COP',
        billing_month TEXT NOT NULL,
        reference TEXT,
        notes TEXT,
        paid_at TEXT NOT NULL,
        recorded_by_name TEXT,
        created_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS idx_billing_payments_month ON billing_payments(billing_month)`,
      `CREATE TABLE IF NOT EXISTS billing_expenses (
        id SERIAL PRIMARY KEY,
        category TEXT NOT NULL,
        description TEXT NOT NULL,
        amount DOUBLE PRECISION NOT NULL,
        currency TEXT NOT NULL DEFAULT 'COP',
        expense_date TEXT NOT NULL,
        expense_month TEXT NOT NULL,
        notes TEXT,
        created_by_name TEXT,
        created_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS idx_billing_expenses_month ON billing_expenses(expense_month)`,
      `CREATE TABLE IF NOT EXISTS webhook_subscriptions (
        id SERIAL PRIMARY KEY,
        name TEXT NOT NULL,
        url TEXT NOT NULL,
        secret TEXT,
        events_json TEXT NOT NULL,
        custom_headers_json TEXT,
        enabled INTEGER NOT NULL DEFAULT 1,
        auto_remind_days_before INTEGER NOT NULL DEFAULT 3,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS webhook_deliveries (
        id SERIAL PRIMARY KEY,
        subscription_id INTEGER NOT NULL REFERENCES webhook_subscriptions(id) ON DELETE CASCADE,
        event TEXT NOT NULL,
        url TEXT NOT NULL,
        status_code INTEGER,
        success INTEGER NOT NULL DEFAULT 0,
        duration_ms INTEGER NOT NULL DEFAULT 0,
        payload_json TEXT,
        response_snippet TEXT,
        error_message TEXT,
        created_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_created ON webhook_deliveries(created_at)`,
      `CREATE TABLE IF NOT EXISTS vehicle_documents (
        id SERIAL PRIMARY KEY,
        device_id INTEGER NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
        doc_type TEXT NOT NULL,
        title TEXT,
        document_number TEXT,
        issuer TEXT,
        issued_at TEXT,
        expires_at TEXT NOT NULL,
        file_data TEXT,
        file_name TEXT,
        notes TEXT,
        notify_days_json TEXT NOT NULL DEFAULT '[30,15,7,1]',
        last_notified_milestone INTEGER,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS idx_vehicle_docs_device ON vehicle_documents(device_id, expires_at)`,
      `CREATE TABLE IF NOT EXISTS pico_placa_configs (
        id SERIAL PRIMARY KEY,
        device_id INTEGER NOT NULL UNIQUE REFERENCES devices(id) ON DELETE CASCADE,
        enabled INTEGER NOT NULL DEFAULT 0,
        city TEXT NOT NULL DEFAULT 'bogota',
        exempt INTEGER NOT NULL DEFAULT 0,
        exempt_reason TEXT,
        custom_days_json TEXT,
        start_time TEXT NOT NULL DEFAULT '06:00',
        end_time TEXT NOT NULL DEFAULT '21:00',
        notify_morning INTEGER NOT NULL DEFAULT 1,
        notify_on_movement INTEGER NOT NULL DEFAULT 1,
        last_alert_date TEXT,
        last_movement_alert_date TEXT,
        updated_at TEXT NOT NULL
      )`,
    ];

    for (const stmt of statements) {
      await this.pool.query(stmt);
    }
  }

  private async ensurePostgresMigrations(): Promise<void> {
    if (!this.pool) return;
    await this.pool.query(
      'ALTER TABLE users ADD COLUMN IF NOT EXISTS company_id INTEGER REFERENCES companies(id) ON DELETE SET NULL'
    );
    await this.pool.query(
      'ALTER TABLE devices ADD COLUMN IF NOT EXISTS company_id INTEGER REFERENCES companies(id) ON DELETE SET NULL'
    );
    await this.pool.query('CREATE INDEX IF NOT EXISTS idx_devices_company ON devices(company_id)');
    await this.pool.query('ALTER TABLE alarm_rules ADD COLUMN IF NOT EXISTS name TEXT');
    await this.pool.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_data TEXT');
    await this.pool.query(
      "ALTER TABLE devices ADD COLUMN IF NOT EXISTS icon_key TEXT NOT NULL DEFAULT 'moto_urban'"
    );
    await this.pool.query('ALTER TABLE devices ADD COLUMN IF NOT EXISTS icon_color TEXT');
    await this.pool.query('ALTER TABLE devices ADD COLUMN IF NOT EXISTS photo_data TEXT');
    await this.pool.query('ALTER TABLE devices ADD COLUMN IF NOT EXISTS plan_name TEXT');
    await this.pool.query('ALTER TABLE devices ADD COLUMN IF NOT EXISTS expires_at TEXT');
    await this.pool.query(
      'ALTER TABLE devices ADD COLUMN IF NOT EXISTS monthly_fee DOUBLE PRECISION NOT NULL DEFAULT 0'
    );
    await this.pool.query(
      "ALTER TABLE devices ADD COLUMN IF NOT EXISTS billing_status TEXT NOT NULL DEFAULT 'paid'"
    );
    await this.pool.query(
      "ALTER TABLE devices ADD COLUMN IF NOT EXISTS billing_action TEXT NOT NULL DEFAULT 'warn_only'"
    );
    await this.pool.query('ALTER TABLE devices ADD COLUMN IF NOT EXISTS billing_note TEXT');
    await this.pool.query('ALTER TABLE devices ADD COLUMN IF NOT EXISTS last_reminder_at TEXT');
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS payment_methods (
        id SERIAL PRIMARY KEY,
        name TEXT NOT NULL,
        type TEXT NOT NULL DEFAULT 'transfer',
        account_holder TEXT,
        account_number TEXT,
        instructions TEXT,
        payment_url TEXT,
        enabled INTEGER NOT NULL DEFAULT 1,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      )
    `);
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS billing_payments (
        id SERIAL PRIMARY KEY,
        device_id INTEGER REFERENCES devices(id) ON DELETE SET NULL,
        user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        device_name TEXT,
        client_name TEXT,
        payment_method_id INTEGER REFERENCES payment_methods(id) ON DELETE SET NULL,
        payment_method_name TEXT,
        amount DOUBLE PRECISION NOT NULL,
        currency TEXT NOT NULL DEFAULT 'COP',
        billing_month TEXT NOT NULL,
        reference TEXT,
        notes TEXT,
        paid_at TEXT NOT NULL,
        recorded_by_name TEXT,
        created_at TEXT NOT NULL
      )
    `);
    await this.pool.query(
      'CREATE INDEX IF NOT EXISTS idx_billing_payments_month ON billing_payments(billing_month)'
    );
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS billing_expenses (
        id SERIAL PRIMARY KEY,
        category TEXT NOT NULL,
        description TEXT NOT NULL,
        amount DOUBLE PRECISION NOT NULL,
        currency TEXT NOT NULL DEFAULT 'COP',
        expense_date TEXT NOT NULL,
        expense_month TEXT NOT NULL,
        notes TEXT,
        created_by_name TEXT,
        created_at TEXT NOT NULL
      )
    `);
    await this.pool.query(
      'CREATE INDEX IF NOT EXISTS idx_billing_expenses_month ON billing_expenses(expense_month)'
    );
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS webhook_subscriptions (
        id SERIAL PRIMARY KEY,
        name TEXT NOT NULL,
        url TEXT NOT NULL,
        secret TEXT,
        events_json TEXT NOT NULL,
        custom_headers_json TEXT,
        enabled INTEGER NOT NULL DEFAULT 1,
        auto_remind_days_before INTEGER NOT NULL DEFAULT 3,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )
    `);
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS webhook_deliveries (
        id SERIAL PRIMARY KEY,
        subscription_id INTEGER NOT NULL REFERENCES webhook_subscriptions(id) ON DELETE CASCADE,
        event TEXT NOT NULL,
        url TEXT NOT NULL,
        status_code INTEGER,
        success INTEGER NOT NULL DEFAULT 0,
        duration_ms INTEGER NOT NULL DEFAULT 0,
        payload_json TEXT,
        response_snippet TEXT,
        error_message TEXT,
        created_at TEXT NOT NULL
      )
    `);
    await this.pool.query(
      'CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_created ON webhook_deliveries(created_at)'
    );
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS vehicle_documents (
        id SERIAL PRIMARY KEY,
        device_id INTEGER NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
        doc_type TEXT NOT NULL,
        title TEXT,
        document_number TEXT,
        issuer TEXT,
        issued_at TEXT,
        expires_at TEXT NOT NULL,
        file_data TEXT,
        file_name TEXT,
        notes TEXT,
        notify_days_json TEXT NOT NULL DEFAULT '[30,15,7,1]',
        last_notified_milestone INTEGER,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )
    `);
    await this.pool.query(
      'CREATE INDEX IF NOT EXISTS idx_vehicle_docs_device ON vehicle_documents(device_id, expires_at)'
    );
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS pico_placa_configs (
        id SERIAL PRIMARY KEY,
        device_id INTEGER NOT NULL UNIQUE REFERENCES devices(id) ON DELETE CASCADE,
        enabled INTEGER NOT NULL DEFAULT 0,
        city TEXT NOT NULL DEFAULT 'bogota',
        exempt INTEGER NOT NULL DEFAULT 0,
        exempt_reason TEXT,
        custom_days_json TEXT,
        start_time TEXT NOT NULL DEFAULT '06:00',
        end_time TEXT NOT NULL DEFAULT '21:00',
        notify_morning INTEGER NOT NULL DEFAULT 1,
        notify_on_movement INTEGER NOT NULL DEFAULT 1,
        last_alert_date TEXT,
        last_movement_alert_date TEXT,
        updated_at TEXT NOT NULL
      )
    `);
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS audit_logs (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        user_name TEXT,
        action TEXT NOT NULL,
        target_type TEXT NOT NULL,
        target_id INTEGER,
        detail TEXT,
        ip_address TEXT,
        created_at TEXT NOT NULL
      )
    `);
    await this.pool.query(
      'CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at)'
    );
    await this.pool.query(`
      DO $$
      DECLARE
        c RECORD;
      BEGIN
        FOR c IN
          SELECT conname FROM pg_constraint
          WHERE conrelid = 'alarm_rules'::regclass AND contype = 'c'
        LOOP
          EXECUTE format('ALTER TABLE alarm_rules DROP CONSTRAINT %I', c.conname);
        END LOOP;
      END $$;
    `);
    await this.pool.query(`
      ALTER TABLE alarm_rules ADD CONSTRAINT alarm_rules_type_check CHECK (type IN (
        'overspeed', 'geofence_exit', 'geofence_enter', 'unauthorized_movement',
        'low_battery', 'power_cut', 'sos', 'ignition_on', 'ignition_off',
        'movement_start', 'idle_time', 'offline'
      ))
    `);
  }

  private createSqliteSchema(): void {
    if (!this.db) throw new Error('SQLite no inicializado');
    this.db.run(`
      CREATE TABLE IF NOT EXISTS companies (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL UNIQUE,
        tax_id TEXT,
        max_vehicles INTEGER NOT NULL DEFAULT 50,
        contact_email TEXT,
        phone TEXT,
        active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        company_id INTEGER,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'client' CHECK (role IN ('admin', 'client')),
        phone TEXT,
        timezone TEXT NOT NULL DEFAULT 'America/Bogota',
        active INTEGER NOT NULL DEFAULT 1,
        avatar_data TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS devices (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        owner_id INTEGER NOT NULL,
        company_id INTEGER,
        traccar_device_id INTEGER,
        unique_id TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        plate TEXT,
        brand TEXT,
        model TEXT,
        vehicle_type TEXT NOT NULL DEFAULT 'moto' CHECK (vehicle_type IN ('moto', 'car', 'truck')),
        icon_key TEXT NOT NULL DEFAULT 'moto_urban',
        icon_color TEXT,
        photo_data TEXT,
        plan_name TEXT,
        expires_at TEXT,
        monthly_fee REAL NOT NULL DEFAULT 0,
        billing_status TEXT NOT NULL DEFAULT 'paid',
        billing_action TEXT NOT NULL DEFAULT 'warn_only',
        billing_note TEXT,
        last_reminder_at TEXT,
        status TEXT NOT NULL DEFAULT 'offline' CHECK (status IN ('online', 'offline')),
        engine_locked INTEGER NOT NULL DEFAULT 0,
        pending_lock INTEGER NOT NULL DEFAULT 0,
        speed_limit_kmh REAL NOT NULL DEFAULT 80,
        geofence_lat REAL,
        geofence_lng REAL,
        geofence_radius_m REAL,
        last_lat REAL,
        last_lng REAL,
        last_speed_kmh REAL NOT NULL DEFAULT 0,
        last_course REAL NOT NULL DEFAULT 0,
        last_battery REAL NOT NULL DEFAULT 100,
        last_ignition INTEGER NOT NULL DEFAULT 0,
        last_address TEXT,
        last_update TEXT,
        created_at TEXT NOT NULL,
        FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE SET NULL
      );

      CREATE INDEX IF NOT EXISTS idx_devices_owner ON devices(owner_id);

      CREATE TABLE IF NOT EXISTS positions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        device_id INTEGER NOT NULL,
        lat REAL NOT NULL,
        lng REAL NOT NULL,
        altitude REAL NOT NULL DEFAULT 0,
        speed_kmh REAL NOT NULL DEFAULT 0,
        course REAL NOT NULL DEFAULT 0,
        battery REAL NOT NULL DEFAULT 100,
        ignition INTEGER NOT NULL DEFAULT 0,
        address TEXT,
        recorded_at TEXT NOT NULL,
        FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_positions_device_time ON positions(device_id, recorded_at);

      CREATE TABLE IF NOT EXISTS alarm_rules (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        device_id INTEGER NOT NULL,
        name TEXT,
        type TEXT NOT NULL CHECK (type IN (
          'overspeed', 'geofence_exit', 'geofence_enter', 'unauthorized_movement',
          'low_battery', 'power_cut', 'sos', 'ignition_on', 'ignition_off',
          'movement_start', 'idle_time', 'offline'
        )),
        enabled INTEGER NOT NULL DEFAULT 1,
        threshold_value REAL,
        notify_web INTEGER NOT NULL DEFAULT 1,
        notify_push INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_alarms_device ON alarm_rules(device_id);

      CREATE TABLE IF NOT EXISTS notifications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        device_id INTEGER NOT NULL,
        type TEXT NOT NULL,
        severity TEXT NOT NULL DEFAULT 'warning' CHECK (severity IN ('info', 'warning', 'critical')),
        title TEXT NOT NULL,
        message TEXT NOT NULL,
        lat REAL,
        lng REAL,
        is_read INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, created_at);

      CREATE TABLE IF NOT EXISTS lock_schedules (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        device_id INTEGER NOT NULL,
        name TEXT NOT NULL,
        lock_time TEXT NOT NULL,
        unlock_time TEXT,
        days_of_week TEXT NOT NULL,
        timezone TEXT NOT NULL DEFAULT 'America/Bogota',
        safe_max_speed_kmh REAL NOT NULL DEFAULT 10,
        enabled INTEGER NOT NULL DEFAULT 1,
        last_lock_run_date TEXT,
        last_unlock_run_date TEXT,
        created_at TEXT NOT NULL,
        FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_schedules_device ON lock_schedules(device_id);

      CREATE TABLE IF NOT EXISTS command_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        device_id INTEGER NOT NULL,
        user_id INTEGER,
        command_type TEXT NOT NULL CHECK (command_type IN ('engineStop', 'engineResume', 'engineStart', 'custom')),
        source TEXT NOT NULL CHECK (source IN ('manual', 'schedule', 'alarm', 'test')),
        status TEXT NOT NULL CHECK (status IN ('sent', 'queued', 'pending_stop', 'failed')),
        detail TEXT,
        created_at TEXT NOT NULL,
        FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
      );

      CREATE INDEX IF NOT EXISTS idx_commands_device ON command_logs(device_id, created_at);

      CREATE TABLE IF NOT EXISTS audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER,
        user_name TEXT,
        action TEXT NOT NULL,
        target_type TEXT NOT NULL,
        target_id INTEGER,
        detail TEXT,
        ip_address TEXT,
        created_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
      );

      CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at);

      CREATE TABLE IF NOT EXISTS payment_methods (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        type TEXT NOT NULL DEFAULT 'transfer',
        account_holder TEXT,
        account_number TEXT,
        instructions TEXT,
        payment_url TEXT,
        enabled INTEGER NOT NULL DEFAULT 1,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS billing_payments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        device_id INTEGER,
        user_id INTEGER,
        device_name TEXT,
        client_name TEXT,
        payment_method_id INTEGER,
        payment_method_name TEXT,
        amount REAL NOT NULL,
        currency TEXT NOT NULL DEFAULT 'COP',
        billing_month TEXT NOT NULL,
        reference TEXT,
        notes TEXT,
        paid_at TEXT NOT NULL,
        recorded_by_name TEXT,
        created_at TEXT NOT NULL,
        FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE SET NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
        FOREIGN KEY (payment_method_id) REFERENCES payment_methods(id) ON DELETE SET NULL
      );

      CREATE INDEX IF NOT EXISTS idx_billing_payments_month ON billing_payments(billing_month);

      CREATE TABLE IF NOT EXISTS billing_expenses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        category TEXT NOT NULL,
        description TEXT NOT NULL,
        amount REAL NOT NULL,
        currency TEXT NOT NULL DEFAULT 'COP',
        expense_date TEXT NOT NULL,
        expense_month TEXT NOT NULL,
        notes TEXT,
        created_by_name TEXT,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_billing_expenses_month ON billing_expenses(expense_month);

      CREATE TABLE IF NOT EXISTS webhook_subscriptions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        url TEXT NOT NULL,
        secret TEXT,
        events_json TEXT NOT NULL,
        custom_headers_json TEXT,
        enabled INTEGER NOT NULL DEFAULT 1,
        auto_remind_days_before INTEGER NOT NULL DEFAULT 3,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS webhook_deliveries (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        subscription_id INTEGER NOT NULL,
        event TEXT NOT NULL,
        url TEXT NOT NULL,
        status_code INTEGER,
        success INTEGER NOT NULL DEFAULT 0,
        duration_ms INTEGER NOT NULL DEFAULT 0,
        payload_json TEXT,
        response_snippet TEXT,
        error_message TEXT,
        created_at TEXT NOT NULL,
        FOREIGN KEY (subscription_id) REFERENCES webhook_subscriptions(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_created ON webhook_deliveries(created_at);

      CREATE TABLE IF NOT EXISTS vehicle_documents (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        device_id INTEGER NOT NULL,
        doc_type TEXT NOT NULL,
        title TEXT,
        document_number TEXT,
        issuer TEXT,
        issued_at TEXT,
        expires_at TEXT NOT NULL,
        file_data TEXT,
        file_name TEXT,
        notes TEXT,
        notify_days_json TEXT NOT NULL DEFAULT '[30,15,7,1]',
        last_notified_milestone INTEGER,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_vehicle_docs_device ON vehicle_documents(device_id, expires_at);

      CREATE TABLE IF NOT EXISTS pico_placa_configs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        device_id INTEGER NOT NULL UNIQUE,
        enabled INTEGER NOT NULL DEFAULT 0,
        city TEXT NOT NULL DEFAULT 'bogota',
        exempt INTEGER NOT NULL DEFAULT 0,
        exempt_reason TEXT,
        custom_days_json TEXT,
        start_time TEXT NOT NULL DEFAULT '06:00',
        end_time TEXT NOT NULL DEFAULT '21:00',
        notify_morning INTEGER NOT NULL DEFAULT 1,
        notify_on_movement INTEGER NOT NULL DEFAULT 1,
        last_alert_date TEXT,
        last_movement_alert_date TEXT,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE
      );
    `);
  }

  private sqliteAllSync<T = Record<string, unknown>>(sql: string, params: SqlParam[] = []): T[] {
    if (!this.db) throw new Error('SQLite no inicializado');
    const stmt = this.db.prepare(sql);
    try {
      stmt.bind(params as SqlValue[]);
      const rows: T[] = [];
      while (stmt.step()) {
        rows.push(stmt.getAsObject() as unknown as T);
      }
      return rows;
    } finally {
      stmt.free();
    }
  }

  /** Migraciones incrementales seguras para bases SQLite existentes en disco. */
  private ensureSqliteMigrations(): void {
    if (!this.db) return;
    const userCols = this.sqliteAllSync<{ name: string }>('PRAGMA table_info(users)').map((c) => c.name);
    if (!userCols.includes('company_id')) {
      this.db.run(
        'ALTER TABLE users ADD COLUMN company_id INTEGER REFERENCES companies(id) ON DELETE SET NULL;'
      );
    }
    if (!userCols.includes('avatar_data')) {
      this.db.run('ALTER TABLE users ADD COLUMN avatar_data TEXT;');
    }

    const deviceCols = this.sqliteAllSync<{ name: string }>('PRAGMA table_info(devices)').map(
      (c) => c.name
    );
    if (!deviceCols.includes('company_id')) {
      this.db.run(
        'ALTER TABLE devices ADD COLUMN company_id INTEGER REFERENCES companies(id) ON DELETE SET NULL;'
      );
    }
    if (!deviceCols.includes('icon_key')) {
      this.db.run("ALTER TABLE devices ADD COLUMN icon_key TEXT NOT NULL DEFAULT 'moto_urban';");
    }
    if (!deviceCols.includes('icon_color')) {
      this.db.run('ALTER TABLE devices ADD COLUMN icon_color TEXT;');
    }
    if (!deviceCols.includes('photo_data')) {
      this.db.run('ALTER TABLE devices ADD COLUMN photo_data TEXT;');
    }
    if (!deviceCols.includes('plan_name')) {
      this.db.run('ALTER TABLE devices ADD COLUMN plan_name TEXT;');
    }
    if (!deviceCols.includes('expires_at')) {
      this.db.run('ALTER TABLE devices ADD COLUMN expires_at TEXT;');
    }
    if (!deviceCols.includes('monthly_fee')) {
      this.db.run('ALTER TABLE devices ADD COLUMN monthly_fee REAL NOT NULL DEFAULT 0;');
    }
    if (!deviceCols.includes('billing_status')) {
      this.db.run("ALTER TABLE devices ADD COLUMN billing_status TEXT NOT NULL DEFAULT 'paid';");
    }
    if (!deviceCols.includes('billing_action')) {
      this.db.run(
        "ALTER TABLE devices ADD COLUMN billing_action TEXT NOT NULL DEFAULT 'warn_only';"
      );
    }
    if (!deviceCols.includes('billing_note')) {
      this.db.run('ALTER TABLE devices ADD COLUMN billing_note TEXT;');
    }
    if (!deviceCols.includes('last_reminder_at')) {
      this.db.run('ALTER TABLE devices ADD COLUMN last_reminder_at TEXT;');
    }

    this.db.run(`
      CREATE TABLE IF NOT EXISTS payment_methods (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        type TEXT NOT NULL DEFAULT 'transfer',
        account_holder TEXT,
        account_number TEXT,
        instructions TEXT,
        payment_url TEXT,
        enabled INTEGER NOT NULL DEFAULT 1,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS billing_payments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        device_id INTEGER,
        user_id INTEGER,
        device_name TEXT,
        client_name TEXT,
        payment_method_id INTEGER,
        payment_method_name TEXT,
        amount REAL NOT NULL,
        currency TEXT NOT NULL DEFAULT 'COP',
        billing_month TEXT NOT NULL,
        reference TEXT,
        notes TEXT,
        paid_at TEXT NOT NULL,
        recorded_by_name TEXT,
        created_at TEXT NOT NULL,
        FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE SET NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
        FOREIGN KEY (payment_method_id) REFERENCES payment_methods(id) ON DELETE SET NULL
      );
      CREATE INDEX IF NOT EXISTS idx_billing_payments_month ON billing_payments(billing_month);

      CREATE TABLE IF NOT EXISTS billing_expenses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        category TEXT NOT NULL,
        description TEXT NOT NULL,
        amount REAL NOT NULL,
        currency TEXT NOT NULL DEFAULT 'COP',
        expense_date TEXT NOT NULL,
        expense_month TEXT NOT NULL,
        notes TEXT,
        created_by_name TEXT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_billing_expenses_month ON billing_expenses(expense_month);

      CREATE TABLE IF NOT EXISTS webhook_subscriptions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        url TEXT NOT NULL,
        secret TEXT,
        events_json TEXT NOT NULL,
        custom_headers_json TEXT,
        enabled INTEGER NOT NULL DEFAULT 1,
        auto_remind_days_before INTEGER NOT NULL DEFAULT 3,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS webhook_deliveries (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        subscription_id INTEGER NOT NULL,
        event TEXT NOT NULL,
        url TEXT NOT NULL,
        status_code INTEGER,
        success INTEGER NOT NULL DEFAULT 0,
        duration_ms INTEGER NOT NULL DEFAULT 0,
        payload_json TEXT,
        response_snippet TEXT,
        error_message TEXT,
        created_at TEXT NOT NULL,
        FOREIGN KEY (subscription_id) REFERENCES webhook_subscriptions(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_created ON webhook_deliveries(created_at);
    `);

    this.db.run(`
      CREATE TABLE IF NOT EXISTS audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER,
        user_name TEXT,
        action TEXT NOT NULL,
        target_type TEXT NOT NULL,
        target_id INTEGER,
        detail TEXT,
        ip_address TEXT,
        created_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
      );
      CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at);

      CREATE TABLE IF NOT EXISTS payment_methods (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        type TEXT NOT NULL DEFAULT 'transfer',
        account_holder TEXT,
        account_number TEXT,
        instructions TEXT,
        payment_url TEXT,
        enabled INTEGER NOT NULL DEFAULT 1,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS billing_payments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        device_id INTEGER,
        user_id INTEGER,
        device_name TEXT,
        client_name TEXT,
        payment_method_id INTEGER,
        payment_method_name TEXT,
        amount REAL NOT NULL,
        currency TEXT NOT NULL DEFAULT 'COP',
        billing_month TEXT NOT NULL,
        reference TEXT,
        notes TEXT,
        paid_at TEXT NOT NULL,
        recorded_by_name TEXT,
        created_at TEXT NOT NULL,
        FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE SET NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
        FOREIGN KEY (payment_method_id) REFERENCES payment_methods(id) ON DELETE SET NULL
      );

      CREATE INDEX IF NOT EXISTS idx_billing_payments_month ON billing_payments(billing_month);

      CREATE TABLE IF NOT EXISTS billing_expenses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        category TEXT NOT NULL,
        description TEXT NOT NULL,
        amount REAL NOT NULL,
        currency TEXT NOT NULL DEFAULT 'COP',
        expense_date TEXT NOT NULL,
        expense_month TEXT NOT NULL,
        notes TEXT,
        created_by_name TEXT,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_billing_expenses_month ON billing_expenses(expense_month);

      CREATE TABLE IF NOT EXISTS webhook_subscriptions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        url TEXT NOT NULL,
        secret TEXT,
        events_json TEXT NOT NULL,
        custom_headers_json TEXT,
        enabled INTEGER NOT NULL DEFAULT 1,
        auto_remind_days_before INTEGER NOT NULL DEFAULT 3,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS webhook_deliveries (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        subscription_id INTEGER NOT NULL,
        event TEXT NOT NULL,
        url TEXT NOT NULL,
        status_code INTEGER,
        success INTEGER NOT NULL DEFAULT 0,
        duration_ms INTEGER NOT NULL DEFAULT 0,
        payload_json TEXT,
        response_snippet TEXT,
        error_message TEXT,
        created_at TEXT NOT NULL,
        FOREIGN KEY (subscription_id) REFERENCES webhook_subscriptions(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_created ON webhook_deliveries(created_at);
    `);

    this.db.run(`
      CREATE TABLE IF NOT EXISTS vehicle_documents (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        device_id INTEGER NOT NULL,
        doc_type TEXT NOT NULL,
        title TEXT,
        document_number TEXT,
        issuer TEXT,
        issued_at TEXT,
        expires_at TEXT NOT NULL,
        file_data TEXT,
        file_name TEXT,
        notes TEXT,
        notify_days_json TEXT NOT NULL DEFAULT '[30,15,7,1]',
        last_notified_milestone INTEGER,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_vehicle_docs_device ON vehicle_documents(device_id, expires_at);

      CREATE TABLE IF NOT EXISTS pico_placa_configs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        device_id INTEGER NOT NULL UNIQUE,
        enabled INTEGER NOT NULL DEFAULT 0,
        city TEXT NOT NULL DEFAULT 'bogota',
        exempt INTEGER NOT NULL DEFAULT 0,
        exempt_reason TEXT,
        custom_days_json TEXT,
        start_time TEXT NOT NULL DEFAULT '06:00',
        end_time TEXT NOT NULL DEFAULT '21:00',
        notify_morning INTEGER NOT NULL DEFAULT 1,
        notify_on_movement INTEGER NOT NULL DEFAULT 1,
        last_alert_date TEXT,
        last_movement_alert_date TEXT,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE
      );
    `);

    this.db.run('CREATE INDEX IF NOT EXISTS idx_devices_company ON devices(company_id);');

    // Actualizar constraint CHECK de command_logs si viene de una versión anterior sin 'engineStart'
    const cmdSql = this.sqliteAllSync<{ sql: string }>(
      `SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'command_logs'`
    )[0]?.sql;
    if (cmdSql && !cmdSql.includes('engineStart')) {
      this.db.run(`
        ALTER TABLE command_logs RENAME TO command_logs_old;
        CREATE TABLE command_logs (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          device_id INTEGER NOT NULL,
          user_id INTEGER,
          command_type TEXT NOT NULL CHECK (command_type IN ('engineStop', 'engineResume', 'engineStart', 'custom')),
          source TEXT NOT NULL CHECK (source IN ('manual', 'schedule', 'alarm', 'test')),
          status TEXT NOT NULL CHECK (status IN ('sent', 'queued', 'pending_stop', 'failed')),
          detail TEXT,
          created_at TEXT NOT NULL,
          FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE,
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
        );
        INSERT INTO command_logs (id, device_id, user_id, command_type, source, status, detail, created_at)
        SELECT id, device_id, user_id, command_type, source, status, detail, created_at FROM command_logs_old;
        DROP TABLE command_logs_old;
        CREATE INDEX IF NOT EXISTS idx_commands_device ON command_logs(device_id, created_at);
      `);
    }

    // Actualizar alarm_rules si viene de una versión anterior sin 'name' o sin los 12 tipos
    const alarmCols = this.sqliteAllSync<{ name: string }>('PRAGMA table_info(alarm_rules)').map(
      (c) => c.name
    );
    const alarmSql = this.sqliteAllSync<{ sql: string }>(
      `SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'alarm_rules'`
    )[0]?.sql;
    if ((alarmCols.length > 0 && !alarmCols.includes('name')) || (alarmSql && !alarmSql.includes('ignition_off'))) {
      const hasName = alarmCols.includes('name');
      this.db.run(`
        ALTER TABLE alarm_rules RENAME TO alarm_rules_old;
        CREATE TABLE alarm_rules (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          device_id INTEGER NOT NULL,
          name TEXT,
          type TEXT NOT NULL CHECK (type IN (
            'overspeed', 'geofence_exit', 'geofence_enter', 'unauthorized_movement',
            'low_battery', 'power_cut', 'sos', 'ignition_on', 'ignition_off',
            'movement_start', 'idle_time', 'offline'
          )),
          enabled INTEGER NOT NULL DEFAULT 1,
          threshold_value REAL,
          notify_web INTEGER NOT NULL DEFAULT 1,
          notify_push INTEGER NOT NULL DEFAULT 1,
          created_at TEXT NOT NULL,
          FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE
        );
        INSERT INTO alarm_rules (id, device_id, name, type, enabled, threshold_value, notify_web, notify_push, created_at)
        SELECT id, device_id, ${hasName ? 'name' : 'NULL'}, type, enabled, threshold_value, notify_web, notify_push, created_at FROM alarm_rules_old;
        DROP TABLE alarm_rules_old;
        CREATE INDEX IF NOT EXISTS idx_alarms_device ON alarm_rules(device_id);
      `);
    }
  }

  /** Ejecuta una consulta SELECT y devuelve todas las filas como objetos. */
  async all<T = Record<string, unknown>>(sql: string, params: SqlParam[] = []): Promise<T[]> {
    if (this.engine === 'postgres') {
      if (!this.pool) throw new Error('PostgreSQL pool no inicializado');
      const pgSql = translateSqlForPostgres(sql, false);
      const res = await this.pool.query(pgSql, params);
      return res.rows as T[];
    }
    return this.sqliteAllSync<T>(sql, params);
  }

  /** Ejecuta una consulta SELECT y devuelve la primera fila o undefined. */
  async get<T = Record<string, unknown>>(sql: string, params: SqlParam[] = []): Promise<T | undefined> {
    const rows = await this.all<T>(sql, params);
    return rows[0];
  }

  /** Ejecuta INSERT / UPDATE / DELETE y devuelve { changes, lastInsertId }. */
  async run(sql: string, params: SqlParam[] = []): Promise<{ changes: number; lastInsertId: number }> {
    if (this.engine === 'postgres') {
      if (!this.pool) throw new Error('PostgreSQL pool no inicializado');
      const pgSql = translateSqlForPostgres(sql, true);
      const res = await this.pool.query(pgSql, params);
      const insertedId = res.rows?.[0]?.id;
      return {
        changes: res.rowCount ?? 0,
        lastInsertId: insertedId !== undefined ? Number(insertedId) : 0,
      };
    }

    if (!this.db) throw new Error('SQLite no inicializado');
    this.db.run(sql, params as SqlValue[]);
    const changes = this.db.getRowsModified();
    const lastIdRow = this.sqliteAllSync<{ id: number }>('SELECT last_insert_rowid() AS id')[0];
    this.persist();
    return { changes, lastInsertId: Number(lastIdRow?.id || 0) };
  }

  /** Guarda el binario SQLite de forma atómica en disco (no-op en PostgreSQL o memoria). */
  persist(): void {
    if (this.engine !== 'sqlite' || this.isMemory || !this.filePath || !this.db) return;
    const data = this.db.export();
    const tmpPath = `${this.filePath}.tmp`;
    fs.writeFileSync(tmpPath, Buffer.from(data));
    fs.renameSync(tmpPath, this.filePath);
  }

  async close(): Promise<void> {
    if (this.engine === 'postgres') {
      if (this.pool) {
        await this.pool.end();
        this.pool = null;
      }
      return;
    }
    this.persist();
    if (this.db) {
      this.db.close();
      this.db = null;
    }
  }
}
