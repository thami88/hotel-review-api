import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';

import { test as base, expect } from '@playwright/test';

import { API, WEB, assertTestEnvironment } from './environment.mjs';

export { expect };

export const test = base.extend({
  db: [
    async ({}, use) => {
      assertTestEnvironment();

      const [{ PrismaClient }, { PrismaPg }] = await Promise.all([
        import('../../dist/generated/prisma/client.js'),
        import('@prisma/adapter-pg'),
      ]);

      const db = new PrismaClient({
        adapter: new PrismaPg({
          connectionString: process.env.DATABASE_URL,
          connectionTimeoutMillis: 5_000,
        }),
      });

      try {
        await db.$connect();

        const [database] =
          await db.$queryRaw`SELECT current_database() AS name`;

        assert.equal(database.name, 'hotel_reviews_e2e');

        await use(db);
      } finally {
        await db.$disconnect();
      }
    },
    { scope: 'worker' },
  ],

  scenario: async ({ db }, use) => {
    const { hashPassword } = await import('better-auth/crypto');

    const password = `E2E-password-${randomBytes(12).toString('hex')}`;
    const passwordHash = await hashPassword(password);

    async function createUser(name, platformRole = 'USER') {
      const id = randomUUID();

      const user = await db.user.create({
        data: {
          id,
          name,
          email: `${id}@example.test`,
          platformRole,
          isActive: true,
          emailVerified: false,

          accounts: {
            create: {
              providerId: 'credential',
              accountId: id,
              password: passwordHash,
            },
          },
        },
      });

      return {
        ...user,
        password,
      };
    }

    const adminA = await createUser('Hotel A administrator');
    const adminB = await createUser('Hotel B administrator');
    const shared = await createUser('Two-hotel administrator');
    const superAdmin = await createUser(
      'Platform administrator',
      'SUPER_ADMIN',
    );

    async function createHotel(label, userIds) {
      const id = randomUUID();

      return db.hotel.create({
        data: {
          id,
          name: `${label} ${id.slice(0, 8)}`,
          slug: `e2e-${id}`,

          memberships: {
            create: userIds.map((userId) => ({
              userId,
              role: 'ADMIN',
              isActive: true,
            })),
          },
        },
      });
    }

    const a = await createHotel('Hotel A', [adminA.id, shared.id]);

    const b = await createHotel('Hotel B', [adminB.id, shared.id]);

    async function invitation(hotelId, overrides = {}) {
      const token = randomBytes(32).toString('base64url');

      const row = await db.reviewInvitation.create({
        data: {
          hotelId,
          tokenHash: createHash('sha256').update(token).digest('hex'),
          expiresAt: new Date(Date.now() + 86_400_000),
          ...overrides,
        },
      });

      return {
        ...row,
        token,
        url: `${WEB}/r#token=${token}`,
      };
    }

    async function review(hotelId, rating = 4) {
      const invite = await invitation(hotelId, {
        usedAt: new Date(),
      });

      return db.review.create({
        data: {
          hotelId,
          invitationId: invite.id,
          submissionKey: randomUUID(),
          displayName: `Guest ${randomUUID().slice(0, 8)}`,
          rating,
          comment: 'The original guest review.',
          visibility: 'PUBLISHED',
        },
      });
    }

    await use({
      a,
      b,
      users: { adminA, adminB, shared, superAdmin },
      invitation,
      review,
    });

    // Do not delete audit records during teardown.
    // The runner removes the entire disposable database after the suite.
  },

  //   otherPage: async ({ browser }, use, testInfo) => {
  //     const context = await browser.newContext({
  //       baseURL: WEB,
  //     });

  //     await context.tracing.start({
  //       screenshots: true,
  //       snapshots: true,
  //       sources: true,
  //     });

  //     const page = await context.newPage();

  //     try {
  //       await use(page);
  //     } finally {
  //       try {
  //         if (testInfo.status !== testInfo.expectedStatus) {
  //           const tracePath = testInfo.outputPath('other-browser-trace.zip');

  //           await context.tracing.stop({
  //             path: tracePath,
  //           });

  //           await testInfo.attach('other-browser-trace', {
  //             path: tracePath,
  //             contentType: 'application/zip',
  //           });
  //         } else {
  //           await context.tracing.stop();
  //         }
  //       } finally {
  //         await context.close();
  //       }
  //     }
  //   },
  otherPage: async ({ browser }, use) => {
    const context = await browser.newContext({
      baseURL: WEB,
    });

    try {
      const page = await context.newPage();
      await use(page);
    } finally {
      await context.close();
    }
  },
});

// export async function submit(page, pathname, click, expectedStatus = 200) {
//   const responsePromise = page.waitForResponse(
//     (response) =>
//       new URL(response.url()).pathname === pathname &&
//       response.request().method() === 'POST',
//   );

//   await click();

//   const response = await responsePromise;

//   expect(response.status(), `${pathname}: ${await response.text()}`).toBe(
//     expectedStatus,
//   );

//   return response;
// }

export async function submit(page, pathname, click, expectedStatus = 200) {
  if (pathname === '/api/auth/sign-in/email') {
    await delay(11_000);
  }

  const responsePromise = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === pathname &&
      response.request().method() === 'POST',
  );

  const [response] = await Promise.all([responsePromise, click()]);

  expect(response.status(), `Unexpected HTTP status for POST ${pathname}`).toBe(
    expectedStatus,
  );

  return response;
}

export async function signIn(page, user) {
  await page.goto(`${WEB}/login`);

  await page.getByLabel('Email', { exact: true }).fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);

  // Pace deliberate login attempts while leaving real auth limits enabled.
  // This is rate-limit pacing, not a wait for the UI to become ready.
  //   await delay(3_500);

  await submit(page, '/api/auth/sign-in/email', () =>
    page
      .getByRole('button', {
        name: 'Sign in',
        exact: true,
      })
      .click(),
  );

  await expect(page).toHaveURL(`${WEB}/dashboard`);
}

export function reviewCard(page, review) {
  return page.getByRole('article').filter({
    has: page.getByRole('heading', {
      name: review.displayName,
      exact: true,
    }),
  });
}

export async function moderate(
  page,
  hotelId,
  review,
  action,
  reason,
  expectedStatus = 200,
) {
  const card = reviewCard(page, review);
  await expect(card).toBeVisible();

  const details = card.locator('details');

  if ((await details.getAttribute('open')) === null) {
    await card
      .getByText('Moderate review', {
        exact: true,
      })
      .click();
  }

  await card
    .getByRole('combobox', { name: 'Action', exact: true })
    .selectOption(action);

  await card.getByRole('textbox', { name: 'Reason', exact: true }).fill(reason);

  return submit(
    page,
    `/api/backend/hotels/${hotelId}/reviews/${review.id}/moderation`,
    () =>
      card
        .getByRole('button', {
          name: 'Apply change',
          exact: true,
        })
        .click(),
    expectedStatus,
  );
}

export async function publicReviews(request, hotelId) {
  const response = await request.get(
    `${API}/v1/public/hotels/${hotelId}/reviews`,
    {
      headers: {
        Origin: 'https://hotel-website.example',
      },
    },
  );

  expect(response.status()).toBe(200);

  const headers = response.headers();

  expect(headers['access-control-allow-origin']).toBe('*');
  expect(headers['access-control-allow-credentials']).toBeUndefined();
  expect(headers['cache-control']).toContain('no-store');

  return response.json();
}

export async function createAdminInvitation(page, hotelId, email) {
  await page.goto(
    `${WEB}/dashboard/hotels/${hotelId}` + '/administrators?view=invitations',
  );

  await page.getByLabel('Administrator email').fill(email);

  const response = await submit(
    page,
    `/api/backend/admin/hotels/${hotelId}/invitations`,
    () =>
      page
        .getByRole('button', {
          name: 'Create administrator invitation',
          exact: true,
        })
        .click(),
    201,
  );

  const result = await response.json();

  await expect(page.getByLabel('Invitation link')).toHaveValue(
    result.invitation.url,
  );

  return result.invitation;
}
