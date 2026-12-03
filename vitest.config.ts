import { defineConfig } from 'vitest/config';
import { loadEnv } from 'vite';
import { resolve } from 'node:path';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const base = env.TEST_DATABASE_URL ?? env.DATABASE_URL ?? '';
  const testDb = base ? Object.assign(new URL(base), { pathname: '/seatsure_test' }).toString() : '';
  // globalSetup runs in this process, which `test.env` does not reach.
  if (base) process.env.TEST_DATABASE_URL = base;

  return {
    test: {
      environment: 'node',
      include: ['lib/**/__tests__/**/*.test.ts', 'components/**/__tests__/**/*.test.ts'],
      testTimeout: 20000,
      globalSetup: ['./test/globalSetup.ts'],
      // Integration tests share one database; running files in parallel would
      // let one file's cleanup delete another file's bookings mid-test.
      fileParallelism: false,
      env: {
        DATABASE_URL: testDb,
        TEST_DATABASE_URL: base,
      },
    },
    resolve: { alias: { '@': resolve(__dirname, '.') } },
  };
});
