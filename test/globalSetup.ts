/**
 * Builds a throwaway database for integration tests, once per test run.
 *
 * Tests run against REAL Postgres with the REAL migration — never a mock. The
 * partial unique index is the thing under test, and a mocked database would
 * pass while the real system double-books.
 *
 * A separate database (seatsure_test) means `npm test` never touches the dev or
 * demo data.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import postgres from 'postgres';
import { seedDatabase } from '../lib/db/seedData';

export const TEST_DB = 'seatsure_test';

export function testUrl(): string {
  const base = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
  if (!base) throw new Error('Set DATABASE_URL (or TEST_DATABASE_URL) in .env.local to run integration tests.');
  const url = new URL(base);
  url.pathname = `/${TEST_DB}`;
  return url.toString();
}

export default async function setup() {
  const admin = new URL(testUrl());
  admin.pathname = '/postgres';
  const adminSql = postgres(admin.toString(), { max: 1, onnotice: () => {} });
  const [exists] = await adminSql`SELECT 1 FROM pg_database WHERE datname = ${TEST_DB}`;
  if (!exists) await adminSql.unsafe(`CREATE DATABASE ${TEST_DB}`);
  await adminSql.end();

  const sql = postgres(testUrl(), { max: 1, onnotice: () => {} });
  const migration = readFileSync(resolve(__dirname, '../drizzle/0000_init.sql'), 'utf8');
  await sql.unsafe(migration);
  await seedDatabase(sql);
  await sql.end();
}
