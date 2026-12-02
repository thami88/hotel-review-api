export const WEB = 'http://localhost:3100';
export const API = 'http://localhost:4100';

export const TEST_DATABASE_URL =
  'postgresql://hotel_e2e:hotel_e2e_password' +
  '@127.0.0.1:55432/hotel_reviews_e2e?schema=public';

export const TEST_ENV = {
  HOTEL_E2E_RUN: '1',
  NODE_ENV: 'test',
  DATABASE_URL: TEST_DATABASE_URL,
  PORT: '4100',
  WEB_ORIGIN: WEB,
  BETTER_AUTH_URL: WEB,
  BACKEND_ORIGIN: API,
  NEXT_PUBLIC_APP_URL: WEB,
  NEXT_TELEMETRY_DISABLED: '1',
};

export function assertTestEnvironment(env = process.env) {
  for (const [name, expected] of Object.entries(TEST_ENV)) {
    if (env[name] !== expected) {
      throw new Error(
        `Invalid E2E environment: ${name}. ` +
          'Start tests through test/e2e/run.mjs.',
      );
    }
  }

  if (!env.BETTER_AUTH_SECRET || env.BETTER_AUTH_SECRET.length < 32) {
    throw new Error('An E2E authentication secret is required.');
  }
}
