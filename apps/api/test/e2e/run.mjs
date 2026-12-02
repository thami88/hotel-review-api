import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createServer } from 'node:net';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  TEST_ENV,
  assertTestEnvironment,
} from './environment.mjs';

if (Number(process.versions.node.split('.')[0]) < 24) {
  throw new Error('Use Node.js 24 or newer for this project.');
}

const apiRoot = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../..',
);

const repoRoot = resolve(apiRoot, '../..');
const webRoot = resolve(repoRoot, 'apps/web');
const composeFile = resolve(
  repoRoot,
  'infrastructure/compose.e2e.yaml',
);

const project =
  `hotel-e2e-${process.pid}-${randomBytes(4).toString('hex')}`;

const env = {
  ...process.env,
  ...TEST_ENV,
  BETTER_AUTH_SECRET: randomBytes(48).toString('hex'),
};

assertTestEnvironment(env);

const composeArgs = [
  'compose',
  '--project-name',
  project,
  '--file',
  composeFile,
];

let activeChild;
let cancelledSignal;
let attemptedDatabaseStart = false;

function cancel(signal) {
  if (cancelledSignal) return;
  cancelledSignal = signal;

  const child = activeChild;
  if (!child?.pid) return;

  try {
    process.kill(-child.pid, 'SIGTERM');
  } catch {
    // The child may already have exited.
  }

  const timer = setTimeout(() => {
    try {
      process.kill(-child.pid, 'SIGKILL');
    } catch {
      // Already stopped.
    }
  }, 10_000);

  timer.unref();
  child.once('close', () => clearTimeout(timer));
}

const onInterrupt = () => cancel('SIGINT');
const onTerminate = () => cancel('SIGTERM');

process.on('SIGINT', onInterrupt);
process.on('SIGTERM', onTerminate);

async function assertPortAvailable(port) {
  const server = createServer();

  await new Promise((resolvePromise, reject) => {
    server.once('error', reject);

    server.listen(port, () => {
      server.close((error) => {
        if (error) reject(error);
        else resolvePromise();
      });
    });
  });
}

function run(
  command,
  args,
  cwd = apiRoot,
  extraEnv = {},
  cleanup = false,
) {
  if (cancelledSignal && !cleanup) {
    throw new Error(`Cancelled by ${cancelledSignal}.`);
  }

  return new Promise((resolvePromise, reject) => {
    const child = spawn(command, args, {
      cwd,
      env: { ...env, ...extraEnv },
      stdio: 'inherit',
      shell: false,
      detached: true,
    });

    activeChild = child;

    child.once('error', reject);

    child.once('close', (code, signal) => {
      if (activeChild === child) activeChild = undefined;

      if (code === 0 && (!cancelledSignal || cleanup)) {
        resolvePromise();
      } else {
        reject(
          new Error(
            `${command} failed: ${signal ?? code ?? 'unknown exit'}.`,
          ),
        );
      }
    });
  });
}

console.log(`E2E Compose project: ${project}`);

try {
  for (const requiredPath of [
    composeFile,
    resolve(apiRoot, 'src/main.ts'),
    resolve(apiRoot, 'prisma/migrations'),
    resolve(webRoot, 'package.json'),
  ]) {
    if (!existsSync(requiredPath)) {
      throw new Error(`Required project path missing: ${requiredPath}`);
    }
  }

  for (const port of [3100, 4100, 55432]) {
    await assertPortAvailable(port);
  }

  attemptedDatabaseStart = true;

  await run('docker', [
    ...composeArgs,
    'up',
    '-d',
    '--wait',
    '--wait-timeout',
    '60',
  ]);

  await run('pnpm', ['exec', 'prisma', 'generate']);
  await run('pnpm', ['exec', 'prisma', 'migrate', 'deploy']);
  await run('pnpm', ['exec', 'nest', 'build']);

  for (const output of [
    'dist/main.js',
    'dist/generated/prisma/client.js',
  ]) {
    if (!existsSync(resolve(apiRoot, output))) {
      throw new Error(
        `Expected ${output}. Check the API build configuration.`,
      );
    }
  }

  await run(
    'pnpm',
    ['exec', 'next', 'build'],
    webRoot,
    { NODE_ENV: 'production' },
  );

  await run('pnpm', [
    'exec',
    'playwright',
    'test',
    '--config',
    'playwright.config.mjs',
    ...process.argv.slice(2),
  ]);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);

  process.exitCode =
    cancelledSignal === 'SIGINT'
      ? 130
      : cancelledSignal === 'SIGTERM'
        ? 143
        : 1;
} finally {
  if (attemptedDatabaseStart) {
    try {
      await run(
        'docker',
        [...composeArgs, 'down', '--volumes', '--remove-orphans'],
        apiRoot,
        {},
        true,
      );
    } catch (error) {
      console.error(`Cleanup failed for Compose project ${project}.`);
      console.error(error instanceof Error ? error.message : error);
      process.exitCode = 1;
    }
  }

  process.off('SIGINT', onInterrupt);
  process.off('SIGTERM', onTerminate);
}