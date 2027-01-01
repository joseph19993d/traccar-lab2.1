import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { translateSqlForPostgres } from '../src/db/database';
import { TestSession, setupTestSession } from './helpers';

describe('Adaptador dual PostgreSQL / SQLite', () => {
  let s: TestSession;

  beforeEach(async () => {
    s = await setupTestSession();
  });

  afterEach(async () => {
    await s.ctx.db.close();
  });

  it('convierte placeholders ? a $1..$N para PostgreSQL', () => {
    const sql = 'SELECT * FROM devices WHERE owner_id = ? AND company_id = ? ORDER BY id ASC';
    expect(translateSqlForPostgres(sql)).toBe(
      'SELECT * FROM devices WHERE owner_id = $1 AND company_id = $2 ORDER BY id ASC'
    );
  });

  it('no modifica signos ? dentro de cadenas literales ni comillas escapadas', () => {
    const sql = "SELECT * FROM notifications WHERE message = '¿Qué pasó?''?' AND user_id = ?";
    expect(translateSqlForPostgres(sql)).toBe(
      "SELECT * FROM notifications WHERE message = '¿Qué pasó?''?' AND user_id = $1"
    );
  });

  it('agrega RETURNING id en sentencias INSERT sin duplicarlo ni afectar UPDATE/DELETE/SELECT', () => {
    expect(
      translateSqlForPostgres('INSERT INTO companies (name) VALUES (?);', true)
    ).toBe('INSERT INTO companies (name) VALUES ($1) RETURNING id');

    expect(
      translateSqlForPostgres('INSERT INTO companies (name) VALUES (?) RETURNING id', true)
    ).toBe('INSERT INTO companies (name) VALUES ($1) RETURNING id');

    expect(translateSqlForPostgres('UPDATE companies SET name = ? WHERE id = ?', true)).toBe(
      'UPDATE companies SET name = $1 WHERE id = $2'
    );

    expect(translateSqlForPostgres('DELETE FROM companies WHERE id = ?', true)).toBe(
      'DELETE FROM companies WHERE id = $1'
    );
  });

  it('expone databaseEngine en /api/v1/health usando sqlite en entorno de tests', async () => {
    const res = await request(s.ctx.app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body.databaseEngine).toBe('sqlite');
  });
});
