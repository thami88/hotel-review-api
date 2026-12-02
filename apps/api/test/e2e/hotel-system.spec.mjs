import { createHash, randomUUID } from 'node:crypto';
import { PNG } from 'pngjs';
import jsQR from 'jsqr';

import {
  test,
  expect,
  signIn,
  submit,
  reviewCard,
  moderate,
  publicReviews,
  createAdminInvitation,
} from './fixtures.mjs';

import { WEB } from './environment.mjs';

test('login, tenant isolation, origin protection, and logout', async ({
  page,
  scenario,
  db,
}) => {
  const { a, b, users } = scenario;
  const foreignReview = await scenario.review(b.id);

  await page.goto('/dashboard');
  await expect(page).toHaveURL(`${WEB}/login`);

  await page.getByLabel('Email', { exact: true }).fill(users.adminA.email);
  await page
    .getByLabel('Password', { exact: true })
    .fill('An-incorrect-password-123!');

  await submit(
    page,
    '/api/auth/sign-in/email',
    () =>
      page
        .getByRole('button', {
          name: 'Sign in',
          exact: true,
        })
        .click(),
    401,
  );

  await expect(
    page.getByRole('alert').filter({
      hasText: 'Unable to sign in',
    }),
  ).toBeVisible();

  await signIn(page, users.adminA);

  await expect(
    page.getByRole('heading', {
      name: 'Your hotels',
      exact: true,
    }),
  ).toBeVisible();

  await expect(
    page.locator(`a[href="/dashboard/hotels/${a.id}"]`),
  ).toBeVisible();

  await expect(page.locator(`a[href="/dashboard/hotels/${b.id}"]`)).toHaveCount(
    0,
  );

  const foreignList = await page.request.get(
    `${WEB}/api/backend/hotels/${b.id}/reviews`,
  );

  expect(foreignList.status()).toBe(403);

  const foreignAudit = await page.request.get(
    `${WEB}/api/backend/hotels/${b.id}/audit-events`,
  );

  expect(foreignAudit.status()).toBe(404);

  // A valid hotel ID must not allow access to another hotel's review.
  const mismatchedReview = await page.request.post(
    `${WEB}/api/backend/hotels/${a.id}` +
      `/reviews/${foreignReview.id}/moderation`,
    {
      headers: { Origin: WEB },
      data: {
        action: 'DELETE',
        expectedVersion: foreignReview.version,
        reason: 'Attempt to modify another hotel',
      },
    },
  );

  expect(mismatchedReview.status()).toBe(404);

  const noOrigin = await page.request.post(
    `${WEB}/api/backend/hotels/${a.id}/review-invitations`,
    { data: {} },
  );

  expect(noOrigin.status()).toBe(403);

  const wrongOrigin = await page.request.post(
    `${WEB}/api/backend/hotels/${a.id}/review-invitations`,
    {
      headers: { Origin: 'https://untrusted.example' },
      data: {},
    },
  );

  expect(wrongOrigin.status()).toBe(403);

  const escalation = await page.request.post(
    `${WEB}/api/backend/admin/hotels`,
    {
      headers: { Origin: WEB },
      data: {
        name: 'Unauthorized hotel',
        slug: `unauthorized-${randomUUID()}`,
        adminEmail: `${randomUUID()}@example.test`,
      },
    },
  );

  expect(escalation.status()).toBe(403);

  const unchanged = await db.review.findUniqueOrThrow({
    where: { id: foreignReview.id },
  });

  expect(unchanged.deletedAt).toBeNull();
  expect(unchanged.version).toBe(foreignReview.version);

  expect(
    await db.auditEvent.count({
      where: { entityId: foreignReview.id },
    }),
  ).toBe(0);

  await page.goto(`/dashboard/hotels/${b.id}`);

  await expect(
    page.getByRole('heading', {
      name: '404',
      exact: true,
    }),
  ).toBeVisible();

  await page.goto('/dashboard');

  await page
    .getByRole('button', {
      name: 'Sign out',
      exact: true,
    })
    .click();

  await expect(page).toHaveURL(`${WEB}/login`);

  const me = await page.request.get(`${WEB}/api/backend/me`);
  expect(me.status()).toBe(401);

  expect(
    await db.session.count({
      where: { userId: users.adminA.id },
    }),
  ).toBe(0);

  await page.goto('/dashboard');
  await expect(page).toHaveURL(`${WEB}/login`);
});

test('checkout QR leads to one review, a public rating, and audit records', async ({
  page,
  otherPage,
  request,
  scenario,
  db,
}) => {
  const { a, b, users } = scenario;

  await signIn(page, users.adminA);
  await page.goto(`/dashboard/hotels/${a.id}`);

  const issuedResponse = await submit(
    page,
    `/api/backend/hotels/${a.id}/review-invitations`,
    () =>
      page
        .getByRole('button', {
          name: 'Create checkout QR',
          exact: true,
        })
        .click(),
    201,
  );

  const issued = await issuedResponse.json();

  const qrImage = page.getByRole('img', {
    name: 'Scan to leave a hotel review',
  });

  await expect(qrImage).toBeVisible();

  // Decode the actual image rendered in the administrator's browser.
  const imageSource = await qrImage.getAttribute('src');

  expect(imageSource).toMatch(/^data:image\/png;base64,/);

  const png = PNG.sync.read(Buffer.from(imageSource.split(',')[1], 'base64'));

  const decoded = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);

  expect(decoded).not.toBeNull();
  expect(decoded.data).toBe(issued.reviewUrl);

  await expect(
    page.getByRole('link', {
      name: 'Open review form',
      exact: true,
    }),
  ).toHaveAttribute('href', decoded.data);

  const invitationUrl = new URL(decoded.data);
  const token = new URLSearchParams(invitationUrl.hash.slice(1)).get('token');

  expect(invitationUrl.origin).toBe(WEB);
  expect(invitationUrl.search).toBe('');
  expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);

  // Backend validation must apply even when someone bypasses the form.
  const invalidRating = await request.post(`${WEB}/api/backend/guest/reviews`, {
    data: {
      token,
      submissionKey: randomUUID(),
      displayName: 'Guest',
      rating: 6,
      comment: 'Invalid rating attempt',
    },
  });

  expect(invalidRating.status()).toBe(400);

  const injectedHotel = await request.post(`${WEB}/api/backend/guest/reviews`, {
    data: {
      token,
      submissionKey: randomUUID(),
      hotelId: b.id,
      displayName: 'Guest',
      rating: 5,
      comment: 'Attempt to choose another hotel',
    },
  });

  expect(injectedHotel.status()).toBe(400);

  await otherPage.goto(decoded.data);

  await expect(
    otherPage.getByRole('heading', {
      name: 'How was your stay?',
      exact: true,
    }),
  ).toBeVisible();

  const displayName = `QR Guest ${randomUUID().slice(0, 8)}`;

  const comment =
    'A pleasant stay. ' + '<img src=x onerror="window.__e2eXss=1">';

  await otherPage.getByLabel('Display name').fill(displayName);
  await otherPage.getByLabel('Star rating').selectOption('5');
  await otherPage.getByLabel('Your review').fill(comment);

  const submission = await submit(otherPage, '/api/backend/guest/reviews', () =>
    otherPage
      .getByRole('button', {
        name: 'Submit review',
        exact: true,
      })
      .click(),
  );

  const submittedBody = submission.request().postDataJSON();

  await expect(
    otherPage.getByRole('heading', {
      name: 'Thank you',
      exact: true,
    }),
  ).toBeVisible();

  const retry = await request.post(`${WEB}/api/backend/guest/reviews`, {
    data: submittedBody,
  });

  expect(retry.status()).toBe(200);

  const secondSubmission = await request.post(
    `${WEB}/api/backend/guest/reviews`,
    {
      data: {
        ...submittedBody,
        submissionKey: randomUUID(),
        comment: 'A different second review',
      },
    },
  );

  expect(secondSubmission.status()).toBe(409);

  const reviews = await db.review.findMany({
    where: { invitationId: issued.id },
  });

  expect(reviews).toHaveLength(1);

  const review = reviews[0];

  expect(review).toMatchObject({
    hotelId: a.id,
    displayName,
    rating: 5,
    comment,
    visibility: 'PUBLISHED',
    deletedAt: null,
  });

  const invitation = await db.reviewInvitation.findUniqueOrThrow({
    where: { id: issued.id },
  });

  expect(invitation.usedAt).not.toBeNull();

  expect(invitation.tokenHash).toBe(
    createHash('sha256').update(token).digest('hex'),
  );

  const publicData = await publicReviews(request, a.id);

  expect(publicData.items).toHaveLength(1);

  expect(publicData.summary).toMatchObject({
    reviewCount: 1,
    averageRating: 5,
  });

  expect(publicData.summary.ratingDistribution).toEqual(
    [1, 2, 3, 4, 5].map((rating) => ({
      rating,
      count: rating === 5 ? 1 : 0,
    })),
  );

  expect(Object.keys(publicData.items[0]).sort()).toEqual(
    ['id', 'displayName', 'rating', 'comment', 'createdAt'].sort(),
  );

  const events = await db.auditEvent.findMany({
    where: { hotelId: a.id },
  });

  expect(events.map((event) => event.action).sort()).toEqual(
    ['INVITATION_CREATED', 'INVITATION_USED', 'REVIEW_SUBMITTED'].sort(),
  );

  expect(
    events.find((event) => event.action === 'REVIEW_SUBMITTED'),
  ).toMatchObject({
    entityId: review.id,
    actorType: 'GUEST',
  });

  expect(JSON.stringify(events)).not.toContain(token);

  await otherPage.reload();

  await expect(
    otherPage.getByRole('heading', {
      name: 'Thank you',
      exact: true,
    }),
  ).toBeVisible();

  await page.goto(`/dashboard/hotels/${a.id}/reviews`);

  const card = reviewCard(page, review);

  await expect(card).toContainText(comment);
  await expect(card.locator('img')).toHaveCount(0);

  expect(await page.evaluate(() => window.__e2eXss)).toBeUndefined();
});

test('expired and revoked checkout links cannot accept reviews', async ({
  page,
  request,
  scenario,
  db,
}) => {
  const expired = await scenario.invitation(scenario.a.id, {
    expiresAt: new Date(Date.now() - 60_000),
  });

  const revoked = await scenario.invitation(scenario.a.id, {
    revokedAt: new Date(),
  });

  for (const invitation of [expired, revoked]) {
    await page.goto(invitation.url);

    await expect(
      page.getByRole('heading', {
        name: 'Review link unavailable',
        exact: true,
      }),
    ).toBeVisible();

    await expect(
      page.getByRole('button', {
        name: 'Submit review',
        exact: true,
      }),
    ).toHaveCount(0);

    const response = await request.post(`${WEB}/api/backend/guest/reviews`, {
      data: {
        token: invitation.token,
        submissionKey: randomUUID(),
        displayName: 'Guest',
        rating: 5,
        comment: 'This invitation must not work.',
      },
    });

    expect(response.status()).toBe(410);

    expect(
      await db.review.count({
        where: { invitationId: invitation.id },
      }),
    ).toBe(0);

    const stored = await db.reviewInvitation.findUniqueOrThrow({
      where: { id: invitation.id },
    });

    expect(stored.usedAt).toBeNull();
  }
});

test('hide, soft delete, restore, publish, and audit history agree', async ({
  page,
  request,
  scenario,
  db,
}) => {
  const { a, users } = scenario;
  const review = await scenario.review(a.id);

  await signIn(page, users.adminA);

  const steps = [
    {
      action: 'HIDE',
      from: 'active',
      next: 'hidden',
      visibility: 'HIDDEN',
      deleted: false,
      label: 'Hidden',
      audit: 'REVIEW_HIDDEN',
    },
    {
      action: 'DELETE',
      from: 'hidden',
      next: 'deleted',
      visibility: 'HIDDEN',
      deleted: true,
      label: 'Deleted',
      audit: 'REVIEW_DELETED',
    },
    {
      action: 'RESTORE',
      from: 'deleted',
      next: 'hidden',
      visibility: 'HIDDEN',
      deleted: false,
      label: 'Hidden',
      audit: 'REVIEW_RESTORED',
    },
    {
      action: 'UNHIDE',
      from: 'hidden',
      next: 'published',
      visibility: 'PUBLISHED',
      deleted: false,
      label: 'Published',
      audit: 'REVIEW_UNHIDDEN',
    },
  ];

  let expectedVersion = review.version;

  for (const step of steps) {
    const reason = `E2E moderation ${step.action}`;

    await page.goto(`/dashboard/hotels/${a.id}/reviews?status=${step.from}`);

    await moderate(page, a.id, review, step.action, reason);

    expectedVersion += 1;

    const stored = await db.review.findUniqueOrThrow({
      where: { id: review.id },
    });

    expect(stored.version).toBe(expectedVersion);
    expect(stored.visibility).toBe(step.visibility);
    expect(stored.comment).toBe(review.comment);
    expect(stored.displayName).toBe(review.displayName);

    if (step.deleted) {
      expect(stored.deletedAt).not.toBeNull();
      expect(stored.deletedBy).toBe(users.adminA.id);
      expect(stored.deleteReason).toBe(reason);
    } else {
      expect(stored.deletedAt).toBeNull();
      expect(stored.deletedBy).toBeNull();
      expect(stored.deleteReason).toBeNull();
    }

    await page.goto(`/dashboard/hotels/${a.id}/reviews?status=${step.next}`);

    await expect(
      reviewCard(page, review).getByText(step.label, { exact: true }),
    ).toBeVisible();

    const publicData = await publicReviews(request, a.id);

    const isPublic = step.visibility === 'PUBLISHED' && !step.deleted;

    expect(publicData.items.map((item) => item.id)).toEqual(
      isPublic ? [review.id] : [],
    );

    expect(publicData.summary.reviewCount).toBe(isPublic ? 1 : 0);
    expect(publicData.summary.averageRating).toBe(
      isPublic ? review.rating : null,
    );

    const audit = await db.auditEvent.findMany({
      where: {
        entityId: review.id,
        action: step.audit,
      },
    });

    expect(audit).toHaveLength(1);

    expect(audit[0]).toMatchObject({
      hotelId: a.id,
      actorType: 'USER',
      actorId: users.adminA.id,
      reason,
    });

    expect(audit[0].changes.before.version).toBe(expectedVersion - 1);
    expect(audit[0].changes.after.version).toBe(expectedVersion);
  }

  await page.goto(`/dashboard/hotels/${a.id}/audit-log`);

  await page
    .getByRole('combobox', { name: 'Category', exact: true })
    .selectOption({ value: 'Review' });

  await page
    .getByRole('combobox', { name: 'Performed by', exact: true })
    .selectOption({ value: 'USER' });

  await page
    .getByRole('button', {
      name: 'Apply filters',
      exact: true,
    })
    .click();

  await expect(page).toHaveURL(/entityType=Review/);

  for (const step of steps) {
    await expect(
      page.getByRole('article').filter({
        hasText: `E2E moderation ${step.action}`,
      }),
    ).toBeVisible();
  }

  await page.goto(`/dashboard/hotels/${a.id}/reviews/${review.id}/history`);

  await expect(
    page.getByRole('heading', {
      name: 'Review history',
      exact: true,
    }),
  ).toBeVisible();

  for (const step of steps) {
    const eventCard = page
      .getByRole('region', { name: 'Audit events', exact: true })
      .getByRole('article')
      .filter({
        has: page.getByText(`Reason: E2E moderation ${step.action}`, {
          exact: true,
        }),
      });

    await expect(eventCard).toHaveCount(1);
    await expect(eventCard).toBeVisible();
  }
});

test('a stale browser tab cannot overwrite a newer moderation change', async ({
  page,
  scenario,
  db,
}) => {
  const { a, users } = scenario;
  const review = await scenario.review(a.id);

  await signIn(page, users.adminA);

  const stalePage = await page.context().newPage();

  try {
    const path = `/dashboard/hotels/${a.id}/reviews`;

    await page.goto(path);
    await stalePage.goto(path);

    await expect(
      reviewCard(stalePage, review).getByText('Published', { exact: true }),
    ).toBeVisible();

    await moderate(page, a.id, review, 'HIDE', 'First administrator decision');

    await moderate(
      stalePage,
      a.id,
      review,
      'DELETE',
      'Outdated administrator decision',
      409,
    );

    await expect(
      reviewCard(stalePage, review).getByRole('alert'),
    ).toContainText('This review changed');

    await expect(
      reviewCard(stalePage, review).getByRole('button', {
        name: 'Reload latest version',
        exact: true,
      }),
    ).toBeVisible();

    const stored = await db.review.findUniqueOrThrow({
      where: { id: review.id },
    });

    expect(stored.visibility).toBe('HIDDEN');
    expect(stored.deletedAt).toBeNull();
    expect(stored.version).toBe(review.version + 1);

    const events = await db.auditEvent.findMany({
      where: { entityId: review.id },
    });

    expect(events).toHaveLength(1);
    expect(events[0].action).toBe('REVIEW_HIDDEN');
  } finally {
    await stalePage.close();
  }
});

test('super admin creates a hotel and a new administrator joins through the UI', async ({
  page,
  otherPage,
  scenario,
  db,
}) => {
  await signIn(page, scenario.users.superAdmin);
  await page.goto('/admin/hotels/new');

  const suffix = randomUUID();
  const hotelName = `New hotel ${suffix.slice(0, 8)}`;
  const email = `${suffix}@example.test`;
  const password = `New-admin-password-${suffix}`;

  await page.getByLabel('Hotel name').fill(hotelName);
  await page.getByLabel('Hotel slug').fill(`new-hotel-${suffix}`);
  await page.getByLabel('Administrator email').fill(email);

  const response = await submit(
    page,
    '/api/backend/admin/hotels',
    () =>
      page
        .getByRole('button', {
          name: 'Create hotel and invitation',
          exact: true,
        })
        .click(),
    201,
  );

  const created = await response.json();

  await expect(page.getByLabel('Invitation link')).toHaveValue(
    created.invitation.url,
  );

  await otherPage.goto(created.invitation.url);

  await expect(
    otherPage.getByRole('heading', {
      name: `Join ${hotelName}`,
      exact: true,
    }),
  ).toBeVisible();

  await otherPage.getByLabel('Your name').fill('New hotel manager');

  await otherPage
    .getByLabel('Password', {
      exact: true,
    })
    .fill(password);

  await otherPage
    .getByLabel('Confirm password', {
      exact: true,
    })
    .fill(password);

  await submit(otherPage, '/api/backend/admin-invitations/accept-new', () =>
    otherPage
      .getByRole('button', {
        name: 'Create account and accept',
        exact: true,
      })
      .click(),
  );

  await expect(
    otherPage.getByRole('heading', {
      name: 'Your account is ready',
      exact: true,
    }),
  ).toBeVisible();

  await signIn(otherPage, { email, password });

  await expect(
    otherPage.locator(`a[href="/dashboard/hotels/${created.hotel.id}"]`),
  ).toBeVisible();

  await expect(
    otherPage.locator(`a[href="/dashboard/hotels/${scenario.a.id}"]`),
  ).toHaveCount(0);

  const user = await db.user.findUniqueOrThrow({
    where: { email },
  });

  expect(user.platformRole).toBe('USER');

  const memberships = await db.hotelMembership.findMany({
    where: { userId: user.id },
  });

  expect(memberships).toHaveLength(1);

  expect(memberships[0]).toMatchObject({
    hotelId: created.hotel.id,
    role: 'ADMIN',
    isActive: true,
  });

  const invitation = await db.adminInvitation.findUniqueOrThrow({
    where: { id: created.invitation.id },
  });

  expect(invitation.acceptedAt).not.toBeNull();
  expect(invitation.acceptedBy).toBe(user.id);

  const events = await db.auditEvent.findMany({
    where: { hotelId: created.hotel.id },
  });

  expect(events.map((event) => event.action)).toEqual(
    expect.arrayContaining([
      'HOTEL_CREATED',
      'ADMIN_INVITATION_CREATED',
      'MEMBERSHIP_CREATED',
      'ADMIN_INVITATION_ACCEPTED',
    ]),
  );

  await otherPage.goto(created.invitation.url);

  await expect(
    otherPage.getByRole('heading', {
      name: 'Invitation accepted',
      exact: true,
    }),
  ).toBeVisible();

  expect(
    await db.hotelMembership.count({
      where: { userId: user.id },
    }),
  ).toBe(1);
});

test('only the invited existing account can accept administrator access', async ({
  page,
  otherPage,
  scenario,
  db,
}) => {
  const { a, b, users } = scenario;

  const credentialBefore = await db.account.findFirstOrThrow({
    where: {
      userId: users.adminA.id,
      providerId: 'credential',
    },
  });

  await signIn(page, users.superAdmin);

  const invitation = await createAdminInvitation(
    page,
    b.id,
    users.adminA.email,
  );

  await signIn(otherPage, users.adminB);
  await otherPage.goto(invitation.url);

  await expect(
    otherPage.getByLabel('Password', {
      exact: true,
    }),
  ).toHaveCount(0);

  await submit(
    otherPage,
    '/api/backend/admin-invitations/accept-existing',
    () =>
      otherPage
        .getByRole('button', {
          name: 'Accept administrator access',
          exact: true,
        })
        .click(),
    403,
  );

  const unaccepted = await db.adminInvitation.findUniqueOrThrow({
    where: { id: invitation.id },
  });

  expect(unaccepted.acceptedAt).toBeNull();

  await otherPage.goto('/dashboard');

  await otherPage
    .getByRole('button', {
      name: 'Sign out',
      exact: true,
    })
    .click();

  await expect(otherPage).toHaveURL(`${WEB}/login`);

  await signIn(otherPage, users.adminA);
  await otherPage.goto(invitation.url);

  await submit(
    otherPage,
    '/api/backend/admin-invitations/accept-existing',
    () =>
      otherPage
        .getByRole('button', {
          name: 'Accept administrator access',
          exact: true,
        })
        .click(),
  );

  await expect(otherPage).toHaveURL(`${WEB}/dashboard`);

  for (const hotel of [a, b]) {
    await expect(
      otherPage.locator(`a[href="/dashboard/hotels/${hotel.id}"]`),
    ).toBeVisible();
  }

  const credentialAfter = await db.account.findUniqueOrThrow({
    where: { id: credentialBefore.id },
  });

  expect(credentialAfter.password).toBe(credentialBefore.password);

  const user = await db.user.findUniqueOrThrow({
    where: { id: users.adminA.id },
  });

  expect(user.platformRole).toBe('USER');

  expect(
    await db.hotelMembership.count({
      where: {
        hotelId: b.id,
        userId: users.adminA.id,
        isActive: true,
      },
    }),
  ).toBe(1);
});

test('revoked administrator invitations cannot create an account', async ({
  page,
  otherPage,
  scenario,
  db,
}) => {
  const { a, users } = scenario;
  const email = `${randomUUID()}@example.test`;

  await signIn(page, users.superAdmin);

  const invitation = await createAdminInvitation(page, a.id, email);

  //   await page
  //     .getByText('Revoke this invitation', {
  //       exact: true,
  //     })
  //     .click();

  //   await page
  //     .getByLabel('Reason', {
  //       exact: true,
  //     })
  //     .fill('Administrator invitation sent to the wrong person');

  //   await submit(
  //     page,
  //     `/api/backend/admin/hotels/${a.id}` +
  //       `/invitations/${invitation.id}/revoke`,
  //     () =>
  //       page
  //         .getByRole('button', {
  //           name: 'Revoke invitation',
  //           exact: true,
  //         })
  //         .click(),
  //   );

  const revokePanel = page.locator('details').filter({
    has: page.getByText('Revoke this invitation', {
      exact: true,
    }),
  });

  await expect(revokePanel).toHaveCount(1);

  await revokePanel
    .getByText('Revoke this invitation', { exact: true })
    .click();

  await revokePanel
    .getByRole('textbox', { name: 'Reason', exact: true })
    .fill('Administrator invitation sent to the wrong person');

  await submit(
    page,
    `/api/backend/admin/hotels/${a.id}` +
      `/invitations/${invitation.id}/revoke`,
    () =>
      revokePanel
        .getByRole('button', {
          name: 'Revoke invitation',
          exact: true,
        })
        .click(),
  );

  await otherPage.goto(invitation.url);

  await expect(
    otherPage.getByRole('heading', {
      name: 'Invitation unavailable',
      exact: true,
    }),
  ).toBeVisible();

  await expect(
    otherPage.getByRole('button', {
      name: 'Create account and accept',
      exact: true,
    }),
  ).toHaveCount(0);

  expect(
    await db.user.count({
      where: { email },
    }),
  ).toBe(0);

  const stored = await db.adminInvitation.findUniqueOrThrow({
    where: { id: invitation.id },
  });

  expect(stored.revokedAt).not.toBeNull();
  expect(stored.revokedBy).toBe(users.superAdmin.id);
  expect(stored.acceptedAt).toBeNull();

  expect(
    await db.auditEvent.count({
      where: {
        entityId: invitation.id,
        action: 'ADMIN_INVITATION_REVOKED',
        actorId: users.superAdmin.id,
      },
    }),
  ).toBe(1);
});

test('disabling one hotel membership takes effect in an existing session', async ({
  page,
  otherPage,
  scenario,
  db,
}) => {
  const { a, b, users } = scenario;

  await signIn(otherPage, users.shared);
  await signIn(page, users.superAdmin);

  const membership = await db.hotelMembership.findFirstOrThrow({
    where: {
      hotelId: a.id,
      userId: users.shared.id,
    },
  });

  await page.goto(`/dashboard/hotels/${a.id}/administrators`);

  const memberCard = page.getByRole('article').filter({
    hasText: users.shared.email,
  });

  await memberCard
    .getByLabel('Reason', {
      exact: true,
    })
    .fill('Manager no longer works at this hotel');

  await submit(
    page,
    `/api/backend/admin/hotels/${a.id}` + `/members/${membership.id}/access`,
    () =>
      memberCard
        .getByRole('button', {
          name: 'Disable hotel access',
          exact: true,
        })
        .click(),
  );

  await expect(memberCard).toContainText('Membership: Disabled');

  // Keep the existing session: authorization must read current membership.
  const hotelAResponse = await otherPage.request.get(
    `${WEB}/api/backend/hotels/${a.id}/reviews`,
  );

  const hotelBResponse = await otherPage.request.get(
    `${WEB}/api/backend/hotels/${b.id}/reviews`,
  );

  const meResponse = await otherPage.request.get(`${WEB}/api/backend/me`);

  expect(hotelAResponse.status()).toBe(403);
  expect(hotelBResponse.status()).toBe(200);
  expect(meResponse.status()).toBe(200);

  await otherPage.goto('/dashboard');

  await expect(
    otherPage.locator(`a[href="/dashboard/hotels/${a.id}"]`),
  ).toHaveCount(0);

  await expect(
    otherPage.locator(`a[href="/dashboard/hotels/${b.id}"]`),
  ).toBeVisible();

  await memberCard
    .getByLabel('Reason', {
      exact: true,
    })
    .fill('Manager has returned to this hotel');

  await submit(
    page,
    `/api/backend/admin/hotels/${a.id}` + `/members/${membership.id}/access`,
    () =>
      memberCard
        .getByRole('button', {
          name: 'Restore hotel access',
          exact: true,
        })
        .click(),
  );

  await expect(memberCard).toContainText('Membership: Enabled');

  await otherPage.goto('/dashboard');

  await expect(
    otherPage.locator(`a[href="/dashboard/hotels/${a.id}"]`),
  ).toBeVisible();

  const restored = await db.hotelMembership.findUniqueOrThrow({
    where: { id: membership.id },
  });

  expect(restored.isActive).toBe(true);
  expect(restored.version).toBe(membership.version + 2);

  const events = await db.auditEvent.findMany({
    where: { entityId: membership.id },
  });

  expect(events.map((event) => event.action).sort()).toEqual(
    ['MEMBERSHIP_DISABLED', 'MEMBERSHIP_REACTIVATED'].sort(),
  );

  expect(events.every((event) => event.actorId === users.superAdmin.id)).toBe(
    true,
  );
});

test('an audit write failure rolls back moderation and audit history is immutable', async ({
  page,
  scenario,
  db,
}) => {
  const { a, users } = scenario;
  const review = await scenario.review(a.id);

  await signIn(page, users.adminA);
  await page.goto(`/dashboard/hotels/${a.id}/reviews`);

  const before = await db.review.findUniqueOrThrow({
    where: { id: review.id },
  });

  // Fault injection is restricted to the disposable E2E database.
  await db.$executeRawUnsafe(`
    CREATE FUNCTION e2e_reject_audit_insert()
    RETURNS trigger
    LANGUAGE plpgsql
    AS $$
    BEGIN
      IF NEW."reason" = 'e2e-force-audit-failure' THEN
        RAISE EXCEPTION 'E2E simulated audit storage failure';
      END IF;

      RETURN NEW;
    END;
    $$;
  `);

  try {
    await db.$executeRawUnsafe(`
      CREATE TRIGGER e2e_reject_audit_insert
      BEFORE INSERT ON "AuditEvent"
      FOR EACH ROW
      EXECUTE FUNCTION e2e_reject_audit_insert();
    `);

    await moderate(page, a.id, review, 'HIDE', 'e2e-force-audit-failure', 500);

    await expect(reviewCard(page, review).getByRole('alert')).toContainText(
      "We couldn't confirm the change",
    );

    const after = await db.review.findUniqueOrThrow({
      where: { id: review.id },
    });

    expect(after).toEqual(before);

    expect(
      await db.auditEvent.count({
        where: { entityId: review.id },
      }),
    ).toBe(0);
  } finally {
    await db.$executeRawUnsafe(`
      DROP TRIGGER IF EXISTS e2e_reject_audit_insert
      ON "AuditEvent";
    `);

    await db.$executeRawUnsafe(`
      DROP FUNCTION IF EXISTS e2e_reject_audit_insert();
    `);
  }

  await page.reload();

  await moderate(
    page,
    a.id,
    review,
    'HIDE',
    'Successful moderation after audit storage recovers',
  );

  const events = await db.auditEvent.findMany({
    where: { entityId: review.id },
  });

  expect(events).toHaveLength(1);

  const event = events[0];

  expect(event.action).toBe('REVIEW_HIDDEN');

  await expect(
    db.auditEvent.update({
      where: { id: event.id },
      data: { reason: 'Attempted history tampering' },
    }),
  ).rejects.toThrow(/append-only/i);

  await expect(
    db.auditEvent.delete({
      where: { id: event.id },
    }),
  ).rejects.toThrow(/append-only/i);

  await expect(
    db.$executeRawUnsafe('TRUNCATE TABLE "AuditEvent"'),
  ).rejects.toThrow(/append-only/i);

  const preserved = await db.auditEvent.findUniqueOrThrow({
    where: { id: event.id },
  });

  expect(preserved).toEqual(event);
});
