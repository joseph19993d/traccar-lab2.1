import fs from 'fs';
import path from 'path';
import initSqlJs, { Database as SqlJsDatabase, SqlValue } from 'sql.js';

/**
 * Capa de base de datos SQLite basada en sql.js (WebAssembly puro).
 * Ventajas:
 *  - No requiere compilar módulos nativos C++ (node-gyp) en Windows ni Docker Alpine.
 *  - Soporta SQL completo, claves foráneas, índices y modo ":memory:" para tests unitarios.
 *  - Persiste automáticamente a disco en cada operación de escritura.
 */
export class AppDatabase {
  private db!: SqlJsDatabase;
  private filePath: string | null = null;
  private isMemory = false;

  async init(dbPath: string): Promise<void> {
    const SQL = await initSqlJs();
    if (dbPath === ':memory:') {
      this.isMemory = true;
      this.filePath = null;
      this.db = new SQL.Database();
    } else {
      this.isMemory = false;
      this.filePath = path.resolve(dbPath);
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
    }

    this.db.run('PRAGMA foreign_keys = ON;');
    this.createSchema();
    this.ensureMigrations();
    this.persist();
  }

  private createSchema(): void {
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
        type TEXT NOT NULL CHECK (type IN (
          'overspeed', 'geofence_exit', 'unauthorized_movement',
          'low_battery', 'power_cut', 'sos', 'ignition_on'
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
    `);
  }

  /** Migraciones incrementales seguras para bases SQLite existentes en disco. */
  private ensureMigrations(): void {
    const userCols = this.all<{ name: string }>('PRAGMA table_info(users)').map((c) => c.name);
    if (!userCols.includes('company_id')) {
      this.db.run('ALTER TABLE users ADD COLUMN company_id INTEGER REFERENCES companies(id) ON DELETE SET NULL;');
    }

    const deviceCols = this.all<{ name: string }>('PRAGMA table_info(devices)').map((c) => c.name);
    if (!deviceCols.includes('company_id')) {
      this.db.run('ALTER TABLE devices ADD COLUMN company_id INTEGER REFERENCES companies(id) ON DELETE SET NULL;');
    }

    this.db.run('CREATE INDEX IF NOT EXISTS idx_devices_company ON devices(company_id);');

    // Actualizar constraint CHECK de command_logs si viene de una versión anterior sin 'engineStart'
    const cmdSql = this.get<{ sql: string }>(
      `SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'command_logs'`
    )?.sql;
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
  }

  /** Ejecuta una consulta SELECT y devuelve todas las filas como objetos. */
  all<T = Record<string, unknown>>(sql: string, params: SqlValue[] = []): T[] {
    const stmt = this.db.prepare(sql);
    try {
      stmt.bind(params);
      const rows: T[] = [];
      while (stmt.step()) {
        rows.push(stmt.getAsObject() as unknown as T);
      }
      return rows;
    } finally {
      stmt.free();
    }
  }

  /** Ejecuta una consulta SELECT y devuelve la primera fila o undefined. */
  get<T = Record<string, unknown>>(sql: string, params: SqlValue[] = []): T | undefined {
    const rows = this.all<T>(sql, params);
    return rows[0];
  }

  /** Ejecuta INSERT / UPDATE / DELETE y devuelve { changes, lastInsertId }. */
  run(sql: string, params: SqlValue[] = []): { changes: number; lastInsertId: number } {
    this.db.run(sql, params);
    const changes = this.db.getRowsModified();
    const lastIdRow = this.get<{ id: number }>('SELECT last_insert_rowid() AS id');
    this.persist();
    return { changes, lastInsertId: Number(lastIdRow?.id || 0) };
  }

  /** Guarda el binario SQLite de forma atómica en disco. */
  persist(): void {
    if (this.isMemory || !this.filePath) return;
    const data = this.db.export();
    const tmpPath = `${this.filePath}.tmp`;
    fs.writeFileSync(tmpPath, Buffer.from(data));
    fs.renameSync(tmpPath, this.filePath);
  }

  close(): void {
    this.persist();
    this.db.close();
  }
}
