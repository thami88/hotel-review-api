# Hotel Review Platform

A platform for collecting guest reviews after hotel checkout, moderating inappropriate content, and publishing approved reviews and ratings through an API.

Each hotel has its own authorized dashboard within the same application. A platform administrator can manage hotels and access their dashboards.

The project uses a pnpm monorepo containing:

- A Next.js frontend.
- A NestJS backend.
- A PostgreSQL database.
- Prisma for database access and migrations.
- Better Auth for administrator authentication.
- Playwright for browser end-to-end testing.
- GitHub Actions for automated verification.

This README explains the business rules, architecture, local setup, implementation sequence, API contracts, testing, and remaining production work.

The application source code, database migrations, and lockfile are required to recreate a working installation. The scaffolding commands create the framework structure; the feature stages explain the application behavior that must be implemented.

---

## 1. What the system does

The main journey is:

1. A platform administrator creates a hotel.
2. The platform administrator invites the hotel's administrator.
3. The hotel administrator accepts the invitation and signs in.
4. When a guest checks out, the hotel administrator creates a review invitation.
5. The system generates a QR code containing the invitation link.
6. The guest scans the QR code and submits a name, star rating, and comment.
7. The review is stored against the correct hotel.
8. The hotel's website retrieves published reviews and rating summaries from the public API.
9. An authorized administrator can hide, soft-delete, restore, or publish a review.
10. Business changes are recorded in audit history.

### Main business rules

- Every hotel is a separate tenant.
- Hotel administrators can access only their assigned active hotels.
- One administrator can be assigned to multiple hotels.
- Guests do not need accounts.
- Each checkout invitation can create at most one review.
- Ratings must be integers from 1 to 5.
- Reviews are published immediately in the current implementation.
- Hidden and soft-deleted reviews are excluded from the public API and public rating calculations.
- Restoring a deleted review returns it to the hidden state.
- Administrators cannot rewrite a guest's original rating or comment through the moderation API.
- Audit records cannot be edited or deleted through the application.

A checkout invitation authorizes its holder to submit a review. The current system does not connect to reservation software or independently verify that the person holding the link stayed at the hotel.

---

## 2. Technology choices

| Area | Technology | Responsibility |
|---|---|---|
| Runtime | Node.js 24 | Runs development tools and applications |
| Package manager | pnpm | Workspace dependencies and scripts |
| Frontend | Next.js App Router | Guest forms and administrator dashboards |
| Language | TypeScript | Application code and shared contracts |
| Styling | Tailwind CSS | Frontend presentation |
| Backend | NestJS with Express | API endpoints, permissions, business rules |
| Database | PostgreSQL 17 | Persistent application data |
| ORM | Prisma 7 | Queries, transactions, schema migrations |
| Authentication | Better Auth 1 | Credentials and database-backed sessions |
| Validation | class-validator and class-transformer | Validate incoming API requests |
| QR generation | qrcode | Produce checkout invitation images |
| Rate limiting | @nestjs/throttler and Better Auth | Limit application and authentication requests |
| Browser testing | Playwright | Exercise the complete application |
| CI | GitHub Actions | Build and test pull requests |

The exact dependency versions belong in the committed package manifests and root `pnpm-lock.yaml`.

For repeatable installation:

```bash
pnpm install --frozen-lockfile
```

Keep the Better Auth frontend, backend, and adapter dependencies compatible. Keep the Prisma CLI, client, and PostgreSQL adapter on compatible Prisma 7 versions.

---

## 3. System architecture

The system is a modular monolith.

There is one frontend, one backend, and one database. Hotel separation is enforced through authorization and hotel-scoped database operations.

A separate hotel dashboard does not require a separate deployment or database.

```mermaid
flowchart TD
    Guest["Guest scanning a checkout QR"] --> Web
    HotelAdmin["Hotel administrator"] --> Web
    SuperAdmin["Platform administrator"] --> Web

    Web["Next.js frontend"]

    subgraph Backend["NestJS backend"]
        Auth["Better Auth"]
        Modules["Hotel, review, onboarding and audit modules"]
        Prisma["Prisma"]
    end

    Web -->|"/api/auth/*"| Auth
    Web -->|"/api/backend/* → /v1/*"| Modules

    Website["Hotel's own website"] -->|"/v1/public/*"| Modules

    Auth --> Prisma
    Modules --> Prisma
    Prisma --> Database["PostgreSQL"]
```

### Responsibility boundaries

**Next.js**

- Displays public and private pages.
- Handles forms and browser interactions.
- Uses the authentication client.
- Fetches private data on the server when appropriate.
- Proxies browser requests to NestJS.
- Displays validation and permission errors.

**NestJS**

- Authenticates requests.
- Checks platform roles and hotel memberships.
- Validates input.
- Enforces invitation lifecycles.
- Performs review moderation.
- Calculates public rating summaries.
- Writes business changes and audit events in transactions.

**PostgreSQL**

- Stores users, hotels, memberships, reviews, invitations, and sessions.
- Enforces unique constraints and foreign keys.
- Enforces the rating range.
- Protects audit records from ordinary updates, deletions, and truncation.

The backend is the authority for permissions. Hiding a frontend button is a usability choice, not an authorization control.

---

## 4. Project organization

```text
hotel-review-platform/
├── .github/
│   └── workflows/
│       └── ci.yml
│
├── apps/
│   ├── api/
│   │   ├── prisma/
│   │   │   ├── schema.prisma
│   │   │   ├── migrations/
│   │   │   └── seed-auth.ts
│   │   │
│   │   ├── prisma.config.ts
│   │   ├── playwright.config.mjs
│   │   ├── tsconfig.json
│   │   ├── tsconfig.build.json
│   │   │
│   │   ├── src/
│   │   │   ├── main.ts
│   │   │   ├── app.module.ts
│   │   │   │
│   │   │   ├── database/
│   │   │   │   ├── database.module.ts
│   │   │   │   └── prisma.service.ts
│   │   │   │
│   │   │   ├── generated/
│   │   │   │   └── prisma/
│   │   │   │
│   │   │   └── modules/
│   │   │       ├── auth/
│   │   │       ├── hotels/
│   │   │       ├── review-collection/
│   │   │       ├── reviews/
│   │   │       ├── public-api/
│   │   │       ├── onboarding/
│   │   │       ├── access-management/
│   │   │       └── audit-log/
│   │   │
│   │   ├── test/
│   │   │   └── e2e/
│   │   │       ├── environment.mjs
│   │   │       ├── run.mjs
│   │   │       ├── fixtures.mjs
│   │   │       └── hotel-system.spec.mjs
│   │   │
│   │   ├── .env.example
│   │   └── package.json
│   │
│   └── web/
│       ├── public/
│       │   └── review-widget-demo.html
│       │
│       ├── src/
│       │   ├── app/
│       │   │   ├── page.tsx
│       │   │   ├── (auth)/
│       │   │   │   ├── login/page.tsx
│       │   │   │   └── join/page.tsx
│       │   │   ├── (guest)/
│       │   │   │   └── r/page.tsx
│       │   │   ├── (platform)/
│       │   │   │   └── admin/hotels/new/page.tsx
│       │   │   └── (hotel)/
│       │   │       └── dashboard/
│       │   │           ├── layout.tsx
│       │   │           ├── page.tsx
│       │   │           └── hotels/[hotelId]/
│       │   │               ├── page.tsx
│       │   │               ├── reviews/
│       │   │               │   ├── page.tsx
│       │   │               │   └── [reviewId]/history/page.tsx
│       │   │               ├── administrators/page.tsx
│       │   │               └── audit-log/page.tsx
│       │   │
│       │   ├── features/
│       │   │   ├── auth/
│       │   │   ├── invitations/
│       │   │   ├── reviews/
│       │   │   ├── onboarding/
│       │   │   ├── access-management/
│       │   │   └── audit-log/
│       │   │
│       │   └── lib/
│       │       ├── api/
│       │       │   ├── server.ts
│       │       │   └── browser.ts
│       │       ├── api-types.ts
│       │       ├── auth-client.ts
│       │       └── invitation-links.ts
│       │
│       ├── next.config.ts
│       ├── .env.example
│       └── package.json
│
├── infrastructure/
│   ├── compose.yaml
│   └── compose.e2e.yaml
│
├── packages/
├── docs/
├── .gitignore
├── package.json
├── pnpm-workspace.yaml
├── pnpm-lock.yaml
└── README.md
```

### Organization rules

- `apps/web` owns browser-facing application code.
- `apps/api` owns database access and business rules.
- `packages` is reserved for reusable packages when they become necessary.
- `infrastructure` contains local infrastructure configuration.
- `docs` can hold additional technical and operational documentation.
- Each application declares its own dependencies.
- The repository has one root lockfile.

Next.js route groups such as `(auth)` and `(hotel)` organize source files. They do not appear in browser URLs.

Do not import Prisma clients, password utilities, or backend secrets into frontend components.

---

## 5. Users, roles, and hotel isolation

There are two levels of authorization.

### Platform role

Stored on `User.platformRole`:

- `USER`
- `SUPER_ADMIN`

### Hotel role

Stored on `HotelMembership.role`:

- `ADMIN`

A hotel administrator is a normal platform user with an active hotel membership.

A super administrator has platform-wide privileges and does not need a membership in every hotel.

| Action | Guest | Hotel administrator | Super administrator |
|---|---|---|---|
| Read public reviews | Yes | Yes | Yes |
| Submit a review | With valid invitation | With valid invitation | With valid invitation |
| Open a private hotel dashboard | No | Assigned active hotels | Any hotel |
| Create checkout invitations | No | Assigned active hotels | Active hotels |
| Moderate reviews | No | Assigned active hotels | Any hotel |
| Read hotel audit history | No | Assigned active hotels | Any hotel |
| Create hotels | No | No | Yes |
| Invite hotel administrators | No | No | Yes |
| Disable or restore hotel memberships | No | No | Yes |
| Modify audit history | No | No | No |

### Tenant isolation example

Suppose:

- Hotel A belongs to administrator Alice.
- Hotel B belongs to administrator Bob.

Alice must not gain access to Hotel B by changing a URL:

```text
/dashboard/hotels/HOTEL_B_ID
```

Alice must also be unable to modify Hotel B's review by placing its review ID inside Hotel A's API route.

The API checks both ownership and authorization:

```text
Authenticated user
        ↓
Current user status
        ↓
Platform role or hotel membership
        ↓
Requested record belongs to the requested hotel
        ↓
Business operation
```

Checks must apply to direct API calls as well as browser navigation.

---

## 6. Database model

| Model | Purpose |
|---|---|
| `Hotel` | Tenant identity, name, slug, active state, deletion state |
| `User` | Administrator identity, platform role, account state |
| `HotelMembership` | Associates an administrator with a hotel |
| `ReviewInvitation` | Authorizes one guest review |
| `Review` | Stores the guest's name, rating, comment, and moderation state |
| `AdminInvitation` | Authorizes a person to become a hotel administrator |
| `AuditEvent` | Records business changes |
| `Session` | Better Auth sessions |
| `Account` | Authentication provider and password-hash records |
| `Verification` | Better Auth verification storage |

### Important relationships

```text
Hotel
  ├── many HotelMembership records
  ├── many ReviewInvitation records
  ├── many Review records
  ├── many AdminInvitation records
  └── many hotel-scoped AuditEvent records

User
  ├── many HotelMembership records
  ├── many Session records
  └── one or more authentication Account records

ReviewInvitation
  └── zero or one Review
```

### Required constraints

- Hotel slugs are unique.
- User email addresses have case-insensitive uniqueness.
- A user has at most one membership record for a particular hotel.
- Invitation token hashes are unique.
- A review invitation can produce at most one review.
- A review's hotel must match its invitation's hotel.
- Review ratings must be between 1 and 5.
- An administrator invitation cannot be accepted and revoked simultaneously.
- Only one outstanding administrator invitation exists for a hotel/email pair.
- Audit history rejects ordinary updates, deletes, and truncation.

---

## 7. Business flow: creating a hotel and its first administrator

### Step 1: Platform administrator signs in

The first platform administrator must already exist.

Local development uses the development seed. Production requires a separate controlled bootstrap process.

### Step 2: Create the hotel

The platform administrator opens:

```text
/admin/hotels/new
```

The form collects:

- Hotel name.
- Unique hotel slug.
- Administrator email address.

The backend creates the hotel and administrator invitation in a transaction.

### Step 3: Share the invitation

The response contains a link such as:

```text
https://reviews.example.com/join#token=ADMIN_INVITATION_TOKEN
```

Administrator invitations expire after 48 hours.

The current implementation displays the link for manual sharing. It does not send an email automatically.

Only the token hash is stored. If the raw link is lost, issue a replacement invitation.

### Step 4: Recipient accepts the invitation

For a new user:

1. Resolve and validate the invitation.
2. Display the hotel and invited email address.
3. Ask for the user's name and password.
4. Create a `USER` account.
5. Create the credential account using Better Auth's password hashing.
6. Create an active `ADMIN` membership for the invited hotel.
7. Mark the invitation accepted.
8. Write the relevant audit events.
9. Ask the user to sign in.

For an existing user:

1. The user signs in.
2. The backend checks that the signed-in identity matches the invitation.
3. The backend creates the authorized hotel membership.
4. The existing password and platform role remain unchanged.
5. Acceptance and audit writes commit together.

The client cannot choose a different hotel, email address, or platform role during acceptance.

### Step 5: Administrator sees the hotel

After login, the new hotel administrator sees only the hotels they are authorized to manage.

Accepting an invitation for another hotel adds another membership to the same account.

---

## 8. Business flow: administrator login

1. The administrator opens `/login`.
2. The browser submits email and password to Better Auth through Next.js.
3. Better Auth validates the credentials.
4. Better Auth creates a database-backed session.
5. The browser receives the session cookie.
6. The frontend navigates to `/dashboard`.
7. The backend returns hotels accessible to the current user.

Authentication proves who the user is.

Authorization determines which hotels and actions that user can access.

The current authentication configuration uses:

- Email/password login.
- Disabled public signup.
- A minimum password length of 12 characters.
- Sessions lasting eight hours.
- Session refresh/update behavior configured for one hour.
- Disabled session cookie caching for permission decisions.
- Fresh account and membership checks in application authorization.

A disabled hotel membership removes access to that hotel without necessarily ending the user's session or removing their other hotel memberships.

Signing out invalidates the session. Redirecting someone to the login page alone is not a logout operation.

---

## 9. Business flow: checkout QR and guest submission

### Step 1: Create an invitation at checkout

The hotel administrator opens the hotel's dashboard and selects:

```text
Create checkout QR
```

The backend:

1. Verifies administrator access.
2. Verifies that the hotel can receive reviews.
3. Generates 32 random bytes.
4. Encodes the token as a base64url string.
5. Stores the SHA-256 token hash.
6. Sets an expiry 14 days in the future.
7. Records `INVITATION_CREATED`.
8. Returns the review URL and QR image.

Example URL:

```text
https://reviews.example.com/r#token=GUEST_INVITATION_TOKEN
```

Each checkout receives a new invitation and QR code.

### Step 2: Guest scans the QR

The guest opens the link without signing in.

The frontend reads the token from the URL fragment and sends it to the invitation resolution endpoint.

Using a fragment keeps the token out of the initial page request URL. Subsequent API requests contain the token in their body, so request-body logging must avoid recording it.

### Step 3: Resolve invitation status

The backend checks the invitation.

Possible outcomes include:

- Ready to receive a review.
- Already used.
- Expired.
- Revoked.
- Unavailable because the hotel cannot receive reviews.
- Invalid token.

A used invitation shows a receipt state instead of another submission form.

The data model supports guest invitation revocation. A dedicated guest-invitation revocation dashboard action is not part of the current UI.

### Step 4: Guest completes the form

Required fields:

| Field | API name | Validation |
|---|---|---|
| Display name | `displayName` | 1–100 characters after normalization |
| Star rating | `rating` | Integer from 1 to 5 |
| Comment | `comment` | 1–5,000 characters after normalization |

The browser also creates a UUID called `submissionKey`.

The guest does not submit a hotel ID. The server determines the hotel from the invitation.

### Step 5: Submit atomically

The backend performs these operations in one transaction:

1. Validate the invitation and submission.
2. Create the review.
3. Mark the invitation used.
4. Create `INVITATION_USED`.
5. Create `REVIEW_SUBMITTED`.
6. Commit.

If the transaction fails, the invitation consumption, review, and audit events roll back together.

New reviews initially have:

```text
visibility = PUBLISHED
deletedAt = null
version = 1
```

### Step 6: Handle retries

The same submission can safely be retried when it uses:

- The same invitation token.
- The same `submissionKey`.
- The same normalized review content.

It returns success without creating a second review.

A different submission using an already consumed invitation returns a conflict.

The database's unique invitation constraint provides an additional protection against duplicate reviews.

---

## 10. Business flow: displaying reviews on a hotel's website

The hotel's website calls the public API:

```text
GET /v1/public/hotels/:hotelId/reviews
GET /v1/public/hotels/:hotelId/rating-summary
```

These are public read endpoints. They do not require administrator credentials or a secret API key.

### Public visibility rule

A review is public only when all of these conditions are true:

```text
Hotel.isActive = true
Hotel.deletedAt = null
Review.visibility = PUBLISHED
Review.deletedAt = null
```

The backend applies this rule to both the review list and rating summary.

### Public review fields

The public response exposes:

- Review ID.
- Display name.
- Rating.
- Comment.
- Creation time.

It excludes internal fields such as:

- Invitation IDs and token hashes.
- Submission keys.
- Moderator identities.
- Deletion reasons.
- Internal version numbers.

### Rating calculation

```text
averageRating =
  total stars from public reviews
  ÷
  number of public reviews
```

The summary is calculated across all eligible reviews for that hotel, not just the current page.

Example:

```text
Published review: 5 stars
Published review: 3 stars
Hidden review:    1 star
Deleted review:   2 stars

Public review count = 2
Public average      = 4.00
```

When there are no public reviews:

```json
{
  "averageRating": null,
  "reviewCount": 0,
  "ratingDistribution": [
    { "rating": 1, "count": 0 },
    { "rating": 2, "count": 0 },
    { "rating": 3, "count": 0 },
    { "rating": 4, "count": 0 },
    { "rating": 5, "count": 0 }
  ]
}
```

The website should display “No reviews yet” when the average is `null`.

### Pagination

The public review endpoint accepts:

- `limit`, up to 50 reviews.
- `cursor`, returned by the previous page.

Clients should treat the public cursor as opaque.

Keep pagination within the same hotel's endpoint.

### Browser integration example

Replace `HOTEL_UUID` with the hotel's actual ID:

```js
async function loadHotelReviews() {
  const response = await fetch(
    'http://localhost:4000/v1/public/hotels/HOTEL_UUID/reviews?limit=10',
    {
      credentials: 'omit',
      cache: 'no-store',
    },
  );

  if (!response.ok) {
    throw new Error('Unable to load hotel reviews');
  }

  return response.json();
}
```

Render guest names and comments as text. Avoid inserting review content into `innerHTML`.

Public CORS permits external hotel websites without credentials. Private administrator endpoints use a separate credentialed policy.

---

## 11. Business flow: moderation and soft deletion

Administrators open:

```text
/dashboard/hotels/:hotelId/reviews
```

The list supports:

- Active reviews.
- Published reviews.
- Hidden reviews.
- Deleted reviews.

Every moderation request includes:

- The action.
- The version the administrator viewed.
- A reason of 3–1,000 characters.

### Moderation actions

| API action | UI meaning | Result |
|---|---|---|
| `HIDE` | Hide review | Set visibility to `HIDDEN` |
| `UNHIDE` | Publish review | Set visibility to `PUBLISHED` |
| `DELETE` | Delete review | Set deletion metadata and preserve the review |
| `RESTORE` | Restore as hidden | Clear deletion metadata and set visibility to `HIDDEN` |

### Soft deletion

Deleting a review updates:

```text
deletedAt
deletedBy
deleteReason
version
```

It preserves:

```text
Original display name
Original rating
Original comment
Invitation relationship
Creation time
Audit history
```

The moderation API does not physically remove the review.

### Restoration

Restoring a review:

1. Clears its current deletion metadata.
2. Sets visibility to `HIDDEN`.
3. Increments its version.
4. Writes `REVIEW_RESTORED`.

The administrator must perform a separate publish action before it appears publicly.

The original deletion event and reason remain in audit history after restoration.

### Concurrent changes

Suppose two browser tabs display version 3.

- Tab A hides the review using `expectedVersion: 3`.
- The server saves the change as version 4.
- Tab B attempts deletion using `expectedVersion: 3`.
- The server returns `409 Conflict`.
- Tab B must reload the current state.

This prevents an outdated page from silently overwriting a newer decision.

### Audit coupling

Each successful moderation action and its audit event commit together.

If the audit insert fails, the review change also rolls back.

Audit actions include:

```text
REVIEW_HIDDEN
REVIEW_UNHIDDEN
REVIEW_DELETED
REVIEW_RESTORED
```

---

## 12. Business flow: changing administrator access

Only a super administrator manages hotel administrator invitations and memberships.

The management page is:

```text
/dashboard/hotels/:hotelId/administrators
```

### Invite an administrator

1. Select the Invitations tab.
2. Enter the administrator's email.
3. Create the invitation.
4. Share the generated link.
5. The recipient accepts through the new-account or existing-account flow.

Issuing a replacement invitation revokes outstanding invitations for the same hotel and email.

Expired invitations remain historical records. Replacement issuance handles their outstanding state transactionally.

### Disable a membership

1. Select the Members tab.
2. Find the administrator.
3. Enter a reason.
4. Select “Disable hotel access”.
5. The backend checks the membership version.
6. The membership becomes inactive.
7. Relevant outstanding administrator invitations are revoked.
8. Audit events are written in the same transaction.

The user's next authorized request to that hotel is denied, even if they already have a session.

Their other hotel memberships remain usable.

### Restore a membership

1. Enter a reason.
2. Select “Restore hotel access”.
3. The backend verifies that the account and hotel are eligible.
4. The membership becomes active.
5. Its version increases.
6. An audit event is written.

Restoring membership does not reactivate revoked invitation links.

A disabled membership must be restored through access management. Issuing another invitation is not a way to bypass the disabled state.

A super administrator's platform-wide authority is separate from hotel membership state.

---

## 13. Audit history

Audit history answers:

- Who performed the action?
- Which hotel did it affect?
- Which record changed?
- What action occurred?
- When did it happen?
- What reason was supplied?
- What relevant state changed?

### Audit event structure

Important fields include:

```text
id
hotelId
actorType
actorId
action
entityType
entityId
changes
reason
requestId
createdAt
```

Actor types:

```text
USER
GUEST
SYSTEM
```

Examples of recorded actions:

```text
HOTEL_CREATED
USER_CREATED
MEMBERSHIP_CREATED
MEMBERSHIP_DISABLED
MEMBERSHIP_REACTIVATED

ADMIN_INVITATION_CREATED
ADMIN_INVITATION_ACCEPTED
ADMIN_INVITATION_REVOKED

INVITATION_CREATED
INVITATION_USED
REVIEW_SUBMITTED

REVIEW_HIDDEN
REVIEW_UNHIDDEN
REVIEW_DELETED
REVIEW_RESTORED
```

### Hotel audit page

```text
/dashboard/hotels/:hotelId/audit-log
```

Supported filters include:

- Entity category.
- Actor type.
- Start date.
- End date.
- Pagination cursor.

Date filters use UTC and include the selected end day.

The API returns an allowlisted projection of event details. Passwords, password hashes, session tokens, and raw invitation tokens must not be included.

Actor names are resolved from current user data. The recorded actor ID is the durable identity reference; the displayed name is not a historical name snapshot.

### Immutability

Audit events are append-only.

They are not soft-deleted.

The database trigger rejects ordinary:

```text
UPDATE
DELETE
TRUNCATE
```

A production database role must also be restricted appropriately. A database owner can change database protections.

### Current audit coverage

The business audit feed covers implemented business mutations that write events.

It does not currently provide complete coverage of:

- Login attempts and authentication failures.
- Every page view.
- Every API read.
- Every rejected request.
- Infrastructure failures.
- Manual changes made directly in the database.

Operational request logs and authentication/security logs require separate implementation.

Events with `hotelId = null` are platform-level events. They are not shown in hotel-scoped audit pages. A platform-wide audit viewer remains separate work.

---

## 14. Local environment configuration

Development addresses:

| Service | Address |
|---|---|
| Next.js | `http://localhost:3000` |
| NestJS | `http://localhost:4000` |
| PostgreSQL | `localhost:5432` |

### Backend example

Create `apps/api/.env.example`:

```dotenv
PORT=4000

WEB_ORIGIN=http://localhost:3000
BETTER_AUTH_URL=http://localhost:3000
BETTER_AUTH_SECRET=

DATABASE_URL="postgresql://hotel_dev:local_dev_password@localhost:5432/hotel_reviews?schema=public"
```

Copy it to `apps/api/.env` for local use.

Generate a secret:

```bash
openssl rand -base64 32
```

Put the generated value into the local `BETTER_AUTH_SECRET`.

### Frontend example

Create `apps/web/.env.example`:

```dotenv
BACKEND_ORIGIN=http://localhost:4000
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

Copy it to `apps/web/.env.local`.

### Environment meanings

| Variable | Meaning |
|---|---|
| `PORT` | NestJS listening port |
| `WEB_ORIGIN` | Allowed administrator frontend origin and invitation-link origin |
| `BETTER_AUTH_URL` | Browser-facing authentication origin |
| `BETTER_AUTH_SECRET` | Authentication signing/encryption secret |
| `DATABASE_URL` | PostgreSQL connection string |
| `BACKEND_ORIGIN` | NestJS address used by Next.js |
| `NEXT_PUBLIC_APP_URL` | Browser-facing Next.js origin |
| `DEV_SEED_PASSWORD` | Temporary local development seed password |

`BETTER_AUTH_URL` uses port 3000 because browser authentication passes through Next.js.

Keep `localhost` consistent during local testing. Mixing `localhost` and `127.0.0.1` changes the browser origin and can affect cookies and origin checks.

Restart the applications after changing environment variables.

---

## 15. Recreate a local installation from the existing source

Use these steps when the repository already contains the implemented application.

### Step 1: Install prerequisites

Install:

- Node.js 24.
- Git.
- Docker Desktop or an equivalent Docker environment.
- The pnpm version recorded in the root `package.json`.

Check:

```bash
node --version
git --version
docker --version
docker compose version
pnpm --version
```

### Step 2: Clone the repository

Replace `YOUR_REPOSITORY_URL` with the actual repository URL:

```bash
git clone YOUR_REPOSITORY_URL hotel-review-platform

cd hotel-review-platform
```

All remaining commands assume the repository root as the working directory.

### Step 3: Create local environment files

For a new checkout:

```bash
cp apps/api/.env.example apps/api/.env

cp apps/web/.env.example apps/web/.env.local
```

Fill in the backend authentication secret as described above.

Keep existing local environment files if you have already configured this checkout.

### Step 4: Install locked dependencies

```bash
pnpm install --frozen-lockfile
```

The root lockfile is the source of dependency resolution.

### Step 5: Start PostgreSQL

```bash
docker compose -f infrastructure/compose.yaml up -d --wait
```

Verify:

```bash
docker compose -f infrastructure/compose.yaml ps
```

The PostgreSQL service should be healthy.

### Step 6: Generate the Prisma client

```bash
pnpm --filter @hotel/api exec prisma generate
```

Expected generated source directory:

```text
apps/api/src/generated/prisma/
```

### Step 7: Replay the committed migrations

```bash
pnpm --filter @hotel/api exec prisma migrate deploy
```

Check migration status:

```bash
pnpm --filter @hotel/api exec prisma migrate status
```

For a fresh installation of existing source, replay the committed migrations.

Create new migrations only when intentionally changing the schema.

### Step 8: Create local demonstration accounts

Temporarily add a password of 12–128 characters to `apps/api/.env`:

```dotenv
DEV_SEED_PASSWORD=replace-with-your-local-development-password
```

Run:

```bash
pnpm --filter @hotel/api exec tsx prisma/seed-auth.ts
```

The development seed creates:

| Email | Access |
|---|---|
| `super@example.test` | Platform administrator |
| `hotel-a@example.test` | Hotel A administrator |
| `hotel-b@example.test` | Hotel B administrator |

All three use the password supplied through `DEV_SEED_PASSWORD`.

The seed also creates Hotel A, Hotel B, memberships, and relevant audit events.

It refuses to overwrite existing demonstration accounts.

Remove `DEV_SEED_PASSWORD` from the environment file after seeding.

The development seed is not the production bootstrap process.

### Step 9: Run both applications

```bash
pnpm dev
```

Open:

```text
http://localhost:3000/login
```

To run them separately:

```bash
pnpm dev:web
```

In another terminal:

```bash
pnpm dev:api
```

### Step 10: Verify the first business journey

1. Sign in as `super@example.test`.
2. Confirm access to both demonstration hotels.
3. Sign out.
4. Sign in as `hotel-a@example.test`.
5. Confirm that only Hotel A appears.
6. Open Hotel A.
7. Create a checkout QR.
8. Open the review link in a separate browser session.
9. Submit a review.
10. Confirm it appears in Hotel A's review list.
11. Hide it with a reason.
12. Confirm it disappears from the public API.
13. Confirm the audit event is visible.

### Step 11: Build

```bash
pnpm --filter @hotel/api exec prisma generate

pnpm build
```

Expected backend entry point:

```text
apps/api/dist/main.js
```

### Step 12: Stop the local database when finished

```bash
docker compose -f infrastructure/compose.yaml down
```

The development database uses a named volume, so this command preserves its data.

---

## 16. Rebuild the project from an empty directory

Use this sequence when implementing the project again.

The stages are ordered by dependency. Complete each stage and verify its behavior before continuing.

### Stage 1: Create the pnpm workspace

```bash
mkdir hotel-review-platform

cd hotel-review-platform

git init

pnpm init

mkdir -p apps packages docs infrastructure
```

Create `pnpm-workspace.yaml`:

```yaml
packages:
  - "apps/*"
  - "packages/*"
```

Use the following root `package.json` structure:

```json
{
  "name": "hotel-review-platform",
  "version": "0.0.0",
  "private": true,
  "scripts": {
    "dev": "pnpm --parallel --filter @hotel/web --filter @hotel/api run dev",
    "dev:web": "pnpm --filter @hotel/web dev",
    "dev:api": "pnpm --filter @hotel/api dev",
    "build": "pnpm -r run build",
    "test:e2e": "node apps/api/test/e2e/run.mjs",
    "test:e2e:headed": "node apps/api/test/e2e/run.mjs --headed",
    "test:e2e:report": "pnpm --filter @hotel/api exec playwright show-report"
  }
}
```

Record the installed pnpm version:

```bash
node <<'NODE'
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');

const packageJson = JSON.parse(
  fs.readFileSync('package.json', 'utf8'),
);

const pnpmVersion = execFileSync(
  'pnpm',
  ['--version'],
  { encoding: 'utf8' },
).trim();

packageJson.packageManager = `pnpm@${pnpmVersion}`;

fs.writeFileSync(
  'package.json',
  JSON.stringify(packageJson, null, 2) + '\n',
);
NODE
```

Create a Next.js 16 frontend skeleton:

```bash
pnpm dlx create-next-app@16 apps/web \
  --typescript \
  --tailwind \
  --eslint \
  --app \
  --src-dir \
  --import-alias "@/*" \
  --use-pnpm \
  --skip-install \
  --disable-git
```

Create a NestJS 11 backend skeleton:

```bash
pnpm dlx @nestjs/cli@11 new api \
  --directory apps/api \
  --package-manager pnpm \
  --skip-install \
  --skip-git \
  --strict
```

Set the package names:

```text
apps/web/package.json → @hotel/web
apps/api/package.json → @hotel/api
```

Add this backend script:

```json
"dev": "nest start --watch"
```

Install the workspace:

```bash
pnpm install
```

These major-version scaffold commands create a compatible starting structure. Exact reconstruction of an existing installation requires its committed lockfile.

### Stage 2: Add database infrastructure and Prisma

Install backend dependencies:

```bash
pnpm --filter @hotel/api add \
  @nestjs/config \
  class-validator \
  class-transformer \
  @prisma/client@7 \
  @prisma/adapter-pg@7 \
  pg \
  dotenv
```

Install development dependencies:

```bash
pnpm --filter @hotel/api add -D \
  prisma@7 \
  @types/pg \
  tsx
```

Create `infrastructure/compose.yaml`:

```yaml
services:
  postgres:
    image: postgres:17
    restart: unless-stopped

    environment:
      POSTGRES_USER: hotel_dev
      POSTGRES_PASSWORD: local_dev_password
      POSTGRES_DB: hotel_reviews

    ports:
      - "127.0.0.1:5432:5432"

    volumes:
      - postgres_data:/var/lib/postgresql/data

    healthcheck:
      test:
        - CMD-SHELL
        - pg_isready -U hotel_dev -d hotel_reviews
      interval: 5s
      timeout: 5s
      retries: 10

volumes:
  postgres_data:
```

Create `apps/api/prisma.config.ts`:

```ts
import 'dotenv/config';

import { defineConfig, env } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    url: env('DATABASE_URL'),
  },
});
```

The Prisma schema begins with:

```prisma
generator client {
  provider = "prisma-client"
  output   = "../src/generated/prisma"
}

datasource db {
  provider = "postgresql"
}
```

Implement the initial models:

```text
Hotel
User
HotelMembership
ReviewInvitation
Review
AuditEvent
```

Create `DatabaseModule` and `PrismaService`.

`PrismaService` uses `PrismaPg` with `DATABASE_URL`, connects through NestJS lifecycle hooks, and disconnects during shutdown.

Create the initial migration and include the rating constraint described in the migration section below.

Verification:

- PostgreSQL is healthy.
- Prisma connects.
- Migrations apply successfully.
- A rating outside 1–5 is rejected by the database.

### Stage 3: Add authentication and authorization

Install:

```bash
pnpm --filter @hotel/api add \
  better-auth@1 \
  @better-auth/prisma-adapter@1
```

Configure the API package for ESM:

```json
"type": "module"
```

Merge these settings into the backend `tsconfig.json`:

```json
{
  "compilerOptions": {
    "module": "NodeNext",
    "moduleResolution": "NodeNext"
  }
}
```

Keep the generated NestJS decorator and metadata compiler settings.

Use `.js` extensions in local backend imports:

```ts
import { AppModule } from './app.module.js';
```

Implement:

```text
auth.service.ts
auth.guard.ts
auth.decorators.ts
auth.types.ts
access.controller.ts
auth.module.ts
```

Extend the schema with:

```text
Session
Account
Verification
User authentication fields
```

Add the authentication migration and development seed.

Required behavior:

- Public signup is disabled.
- Login uses Better Auth.
- Protected requests check the current account state.
- Hotel access checks current membership.
- Platform actions require `SUPER_ADMIN`.
- Private cookie-authenticated mutations validate their origin.

Verification:

- Correct credentials create a real session.
- Invalid credentials fail.
- Hotel A's administrator cannot access Hotel B.
- Super administrators can access both hotels.

### Stage 4: Add login and hotel dashboards

Install frontend dependencies:

```bash
pnpm --filter @hotel/web add better-auth@1 server-only
```

Implement:

```text
src/lib/auth-client.ts
src/lib/api/server.ts
src/lib/api-types.ts
Login form
Sign-out button
Dashboard layout
Accessible hotel list
Hotel detail page
```

Add the Next.js rewrites described later in this README.

Private server-side API requests must forward the incoming session cookie and use uncached data.

Verification:

- Login reaches the dashboard.
- The dashboard lists only accessible hotels.
- Direct unauthorized hotel navigation is rejected.
- Logout invalidates the session.

### Stage 5: Add checkout invitations and guest reviews

Install:

```bash
pnpm --filter @hotel/api add qrcode @nestjs/throttler

pnpm --filter @hotel/api add -D @types/qrcode
```

Implement the `review-collection` backend module.

Add `Review.submissionKey` and its migration.

Implement:

```text
Checkout QR creation component
/r page
Guest review form
Invitation resolution
Submission receipt state
```

Required behavior:

- New invitation per checkout.
- Hash-only token storage.
- Fourteen-day guest invitation expiry.
- Server-derived hotel ownership.
- One review per invitation.
- Safe identical retries.
- Atomic invitation, review, and audit writes.

Verification:

- A QR decodes to the generated review URL.
- A guest can submit a review.
- A duplicate submission does not create another review.
- Expired and revoked invitations cannot create reviews.

### Stage 6: Add review moderation and history

Implement the `reviews` module:

```text
Review listing
Moderation DTOs
Moderation service
Per-review history endpoint
```

Add the moderation migration, indexes, and audit protection trigger.

Implement the frontend review list, filters, moderation form, and history page.

Verification:

- Hide removes a review from public visibility.
- Delete preserves the database record.
- Restore returns it to hidden.
- Publish makes it public.
- Stale versions return a conflict.
- Audit failure rolls back the moderation change.

### Stage 7: Add the public API

Implement the `public-api` module:

```text
Public query validation
Opaque cursor handling
Public review listing
Rating summary
Public response projection
```

Configure:

- Public GET CORS without credentials.
- Credentialed private CORS separately.
- Public cache-control behavior.
- One root throttler registration with endpoint-specific limits.

Verification:

- Hidden and deleted reviews are absent.
- Ratings use the same visibility rules as the list.
- Summaries cover all eligible reviews.
- Pagination does not expose private fields.

### Stage 8: Add hotel onboarding APIs

Implement the `onboarding` module.

Add the `AdminInvitation` model and its migration constraints.

Implement:

```text
Create hotel and invitation
Issue replacement administrator invitation
Resolve administrator invitation
Accept as a new user
Accept as an existing user
Revoke administrator invitation
```

Required behavior:

- Forty-eight-hour expiry.
- Email and hotel binding.
- `USER` platform role for newly invited administrators.
- No password overwrite for existing accounts.
- Atomic account, membership, invitation, and audit changes.

### Stage 9: Add onboarding screens

Implement:

```text
/admin/hotels/new
/join
Reusable hotel onboarding form
Invitation link display
Invitation revocation form
Existing-account login continuation
```

Verification:

- A new administrator can create an account and sign in.
- An existing administrator can add access to another hotel.
- The wrong account cannot accept an invitation.
- Revoked invitations cannot be accepted.

### Stage 10: Add membership access-management APIs

Implement the `access-management` module.

Add:

```text
HotelMembership.version
Membership pagination index
```

Implement:

```text
List hotel memberships
List administrator invitations
Disable membership
Restore membership
```

Verification:

- Disabling access affects an existing session immediately.
- Other hotel memberships remain usable.
- Stale membership changes return conflicts.
- Relevant pending invitations are revoked with the disable operation.

### Stage 11: Add the administrator management page

Implement:

```text
/dashboard/hotels/:hotelId/administrators
```

Provide:

- Members tab.
- Invitations tab.
- Administrator invitation form.
- Membership disable/restore forms.
- Invitation revocation controls.
- Required reasons.
- Reload behavior after uncertain or conflicting responses.

This page is restricted to platform administrators.

### Stage 12: Add hotel audit-log reading

Implement the `audit-log` backend module and frontend page.

Provide:

- Hotel authorization.
- Cursor pagination.
- Entity and actor filters.
- Inclusive UTC date filters.
- Allowlisted change details.
- Current actor-name display.

Verification:

- Administrators see only their authorized hotel events.
- Platform administrators can inspect any hotel's events.
- Sensitive fields are absent.
- Date filters and pagination behave correctly.

### Stage 13: Add browser end-to-end testing

Install:

```bash
pnpm --filter @hotel/api add -D \
  @playwright/test \
  pngjs \
  jsqr
```

Install Chromium:

```bash
pnpm --filter @hotel/api exec playwright install chromium
```

Add the test files listed in the project tree and `compose.e2e.yaml`.

Use the supplied E2E implementation with:

- A disposable PostgreSQL database.
- The actual migration history.
- Compiled NestJS.
- A production Next.js build.
- Real login and cookies.
- Isolated browser sessions.
- Database assertions for persistence and audit behavior.

### Stage 14: Add continuous integration

Add `.github/workflows/ci.yml`.

The workflow should:

1. Check out the source.
2. Install Node.js 24.
3. Install the project's recorded pnpm version.
4. Run `pnpm install --frozen-lockfile`.
5. Verify Docker availability.
6. Install Chromium with Linux dependencies.
7. Run `pnpm test:e2e`.
8. Preserve reports after failures.

Require the `Build and E2E` check before merging into the main branch.

---

## 17. Migration history and custom SQL

Replaying the committed migrations is necessary because some protections are implemented in SQL rather than only in the Prisma schema.

### Migration sequence

| Order | Migration | Main change |
|---|---|---|
| 1 | `initial_schema` | Core hotel, user, membership, review, invitation, and audit models |
| 2 | `add_authentication` | Better Auth models and user authentication fields |
| 3 | `add_review_submission_key` | Guest submission retry identifier |
| 4 | `add_review_moderation` | Review index and append-only audit trigger |
| 5 | `add_admin_invitations` | Administrator invitation model and constraints |
| 6 | `membership_access_management` | Membership version and pagination index |

When rebuilding stage by stage, create each migration after making that stage's schema changes.

### Rating constraint

Append this to the initial migration before applying it:

```sql
ALTER TABLE "Review"
ADD CONSTRAINT "Review_rating_range"
CHECK ("rating" BETWEEN 1 AND 5);
```

### Audit protection

Add this through the moderation migration:

```sql
CREATE FUNCTION prevent_audit_event_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Audit events are append-only';
END;
$$;

CREATE TRIGGER "AuditEvent_append_only"
BEFORE UPDATE OR DELETE OR TRUNCATE
ON "AuditEvent"
FOR EACH STATEMENT
EXECUTE FUNCTION prevent_audit_event_mutation();
```

### Administrator invitation constraints

Add these through the administrator invitation migration:

```sql
CREATE UNIQUE INDEX "User_email_lower_key"
ON "User" (lower("email"));

CREATE UNIQUE INDEX "AdminInvitation_pending_email_key"
ON "AdminInvitation" ("hotelId", "email")
WHERE "acceptedAt" IS NULL
  AND "revokedAt" IS NULL;

ALTER TABLE "AdminInvitation"
ADD CONSTRAINT "AdminInvitation_not_accepted_and_revoked"
CHECK (
  NOT (
    "acceptedAt" IS NOT NULL
    AND "revokedAt" IS NOT NULL
  )
);
```

The pending-invitation index includes expired invitations until they are revoked or replaced. Issuance handles that lifecycle explicitly.

### Creating a new migration

For an intentional schema change:

```bash
pnpm --filter @hotel/api exec prisma format

pnpm --filter @hotel/api exec prisma validate

pnpm --filter @hotel/api exec prisma migrate dev \
  --name describe_the_change \
  --create-only
```

Inspect the generated SQL, append any required custom SQL, then apply:

```bash
pnpm --filter @hotel/api exec prisma migrate dev

pnpm --filter @hotel/api exec prisma generate
```

### Replaying existing migrations

For a clean installation, CI, or a deployment migration job:

```bash
pnpm --filter @hotel/api exec prisma migrate deploy
```

Do not replace migration replay with `prisma db push`; it will not recreate custom migration SQL in the same way.

Do not edit migrations that have already been applied to shared environments. Add a new migration for subsequent changes.

---

## 18. Final application configuration

### Backend build scope

Use this structure for `apps/api/tsconfig.build.json`:

```json
{
  "extends": "./tsconfig.json",
  "compilerOptions": {
    "rootDir": "./src",
    "outDir": "./dist"
  },
  "include": ["src/**/*.ts"],
  "exclude": [
    "node_modules",
    "test",
    "dist",
    "**/*spec.ts"
  ]
}
```

Run development seeds separately through `tsx`.

### NestJS root module

The completed root module registers:

```text
ConfigModule
DatabaseModule
AuthModule
HotelsModule
ThrottlerModule
ReviewCollectionModule
ReviewsModule
PublicApiModule
OnboardingModule
AccessManagementModule
AuditLogModule
```

Register the root throttler configuration once.

### NestJS bootstrap order

The completed bootstrap must:

1. Create the Express application with automatic body parsing disabled.
2. Enable shutdown hooks.
3. Configure public and private CORS behavior.
4. Add public response headers.
5. Mount Better Auth at `/api/auth/*splat`.
6. Add JSON and URL-encoded body parsers.
7. Set the NestJS global controller prefix to `/v1`.
8. Enable the validation pipe.
9. Listen on the configured port.

Better Auth remains outside the `/v1` prefix.

The validation pipe uses:

```ts
new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
});
```

### Next.js proxy configuration

`apps/web/next.config.ts` includes:

```ts
import type { NextConfig } from 'next';

const backendOrigin = process.env.BACKEND_ORIGIN;

if (!backendOrigin) {
  throw new Error('BACKEND_ORIGIN is required');
}

const nextConfig: NextConfig = {
  async rewrites() {
    return [
      {
        source: '/api/auth/:path*',
        destination: `${backendOrigin}/api/auth/:path*`,
      },
      {
        source: '/api/backend/:path*',
        destination: `${backendOrigin}/v1/:path*`,
      },
    ];
  },
};

export default nextConfig;
```

Preserve other project-specific Next.js options when merging this configuration.

### Request paths

| Caller | Request |
|---|---|
| Browser authentication client | `/api/auth/*` |
| Browser application code | `/api/backend/*` |
| Next.js server-side API helper | `${BACKEND_ORIGIN}/v1/*` |
| External hotel website | Public NestJS `/v1/public/*` URL |

---

## 19. API reference

Except for Better Auth routes, the backend endpoints below use `/v1`.

### Authentication and access

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/auth/sign-in/email` | Sign in |
| POST | `/api/auth/sign-out` | Sign out |
| GET | `/v1/me` | Current authenticated user |
| GET | `/v1/admin/access` | Check platform administrator access |
| GET | `/v1/hotels` | List accessible hotels |
| GET | `/v1/hotels/:hotelId` | Get authorized hotel details |
| GET | `/v1/hotels/:hotelId/access` | Check hotel access |

### Guest collection

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/v1/hotels/:hotelId/review-invitations` | Create checkout invitation and QR |
| POST | `/v1/guest/invitations/resolve` | Resolve a guest invitation |
| POST | `/v1/guest/reviews` | Submit a review |

Example submission:

```json
{
  "token": "GUEST_INVITATION_TOKEN",
  "submissionKey": "550e8400-e29b-41d4-a716-446655440000",
  "displayName": "Alex",
  "rating": 5,
  "comment": "Friendly staff and a comfortable room."
}
```

Successful response:

```json
{
  "accepted": true
}
```

### Review management

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/v1/hotels/:hotelId/reviews` | List reviews for moderation |
| POST | `/v1/hotels/:hotelId/reviews/:reviewId/moderation` | Change moderation state |
| GET | `/v1/hotels/:hotelId/reviews/:reviewId/history` | Read review history |

Example moderation body:

```json
{
  "action": "HIDE",
  "expectedVersion": 1,
  "reason": "Comment contains another guest's private information."
}
```

The review list accepts:

```text
status=active
status=published
status=hidden
status=deleted
```

### Public integration

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/v1/public/hotels/:hotelId/reviews` | Published reviews and overall summary |
| GET | `/v1/public/hotels/:hotelId/rating-summary` | Rating summary |

The public review response has this shape:

```json
{
  "hotel": {
    "id": "HOTEL_UUID",
    "name": "Ocean View Hotel"
  },
  "summary": {
    "averageRating": 5,
    "reviewCount": 1,
    "ratingDistribution": [
      { "rating": 1, "count": 0 },
      { "rating": 2, "count": 0 },
      { "rating": 3, "count": 0 },
      { "rating": 4, "count": 0 },
      { "rating": 5, "count": 1 }
    ]
  },
  "items": [
    {
      "id": "REVIEW_UUID",
      "displayName": "Alex",
      "rating": 5,
      "comment": "Friendly staff and a comfortable room.",
      "createdAt": "2026-12-02T10:00:00.000Z"
    }
  ],
  "nextCursor": null
}
```

### Hotel onboarding

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/v1/admin/hotels` | Create hotel and initial invitation |
| POST | `/v1/admin/hotels/:hotelId/invitations` | Invite an administrator |
| POST | `/v1/admin/hotels/:hotelId/invitations/:invitationId/revoke` | Revoke an invitation |
| POST | `/v1/admin-invitations/resolve` | Resolve invitation status |
| POST | `/v1/admin-invitations/accept-new` | Create an invited account |
| POST | `/v1/admin-invitations/accept-existing` | Grant access to the matching signed-in user |

Example hotel creation body:

```json
{
  "name": "Ocean View Hotel",
  "slug": "ocean-view-hotel",
  "adminEmail": "manager@example.test"
}
```

### Access management and audit

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/v1/admin/hotels/:hotelId/members` | List hotel memberships |
| POST | `/v1/admin/hotels/:hotelId/members/:membershipId/access` | Disable or restore membership |
| GET | `/v1/admin/hotels/:hotelId/invitations` | List administrator invitations |
| GET | `/v1/hotels/:hotelId/audit-events` | Read hotel audit events |

Example membership change:

```json
{
  "action": "DISABLE",
  "expectedVersion": 1,
  "reason": "Administrator no longer works at this hotel."
}
```

### Error handling

| Status | Typical meaning |
|---|---|
| `400` | Invalid request data or cursor |
| `401` | Missing, expired, or unavailable session/account |
| `403` | Permission denied or invalid private-request origin |
| `404` | Resource unavailable within the authorized scope |
| `409` | Version conflict, duplicate operation, or incompatible state |
| `410` | Invitation unavailable, expired, or revoked |
| `429` | Rate limit exceeded |
| `500` | Unexpected server failure |

Some endpoints intentionally return `404` for inaccessible resources rather than revealing their existence.

For private mutations made through an HTTP client:

- Preserve the session cookie.
- Send `Origin` matching `WEB_ORIGIN`.
- Send JSON with the correct content type.

---

## 20. Frontend route reference

| Route | Purpose |
|---|---|
| `/login` | Administrator sign-in |
| `/dashboard` | Accessible hotel list |
| `/dashboard/hotels/:hotelId` | Hotel overview |
| `/dashboard/hotels/:hotelId/reviews` | Review moderation |
| `/dashboard/hotels/:hotelId/reviews/:reviewId/history` | Review history |
| `/dashboard/hotels/:hotelId/administrators` | Administrator management |
| `/dashboard/hotels/:hotelId/audit-log` | Hotel audit log |
| `/admin/hotels/new` | Create hotel and initial administrator invitation |
| `/r#token=...` | Guest review submission |
| `/join#token=...` | Administrator invitation acceptance |

---

## 21. End-to-end testing

The supplied Playwright suite exercises the actual frontend, backend, authentication, and database.

### Isolated services

| Service | E2E address |
|---|---|
| Next.js | `http://localhost:3100` |
| NestJS | `http://localhost:4100` |
| PostgreSQL | `127.0.0.1:55432` |
| Database name | `hotel_reviews_e2e` |

The test runner:

1. Checks that test ports are available.
2. Starts a disposable PostgreSQL container.
3. Generates Prisma.
4. Applies the actual migrations.
5. Compiles NestJS.
6. Builds Next.js.
7. Starts the application servers.
8. Executes Playwright tests.
9. Removes the test database.

Fixtures check the test environment and database name before accessing data.

Each test receives its own hotels and users. Authentication uses real credentials and browser sessions.

### Covered scenarios

The supplied suite contains ten tests:

1. Login, tenant isolation, origin protection, and logout.
2. QR decoding, review submission, retry protection, and public results.
3. Expired and revoked guest invitations.
4. Hide, soft delete, restore, publish, and history consistency.
5. Conflicting moderation from a stale browser tab.
6. Hotel creation and new administrator onboarding.
7. Existing-account invitation identity checks.
8. Revoked administrator invitations.
9. Membership disable/restore in an existing session.
10. Audit-write rollback and audit immutability.

Database fixtures prepare test conditions. User-facing workflows use real browser actions.

### Run the suite

```bash
pnpm test:e2e
```

Watch the browser:

```bash
pnpm test:e2e:headed
```

Run one flow:

```bash
node apps/api/test/e2e/run.mjs --headed --grep "checkout QR"
```

Open the report:

```bash
pnpm test:e2e:report
```

Start tests through the runner so the isolated environment is configured correctly.

### Diagnostics

Generated output includes:

```text
apps/api/playwright-report/
apps/api/e2e-results/
```

The suite retains failure traces and relevant screenshots/videos.

The documentation does not establish a passing result. The latest local or CI execution is the evidence of pass/fail status.

---

## 22. Continuous integration

GitHub Actions runs the build and E2E job for:

- Pull requests targeting `main`.
- Pushes to `main`.
- Manual workflow dispatch.

The workflow uses:

```text
.github/workflows/ci.yml
```

Its required check is named:

```text
Build and E2E
```

The workflow calls the same root command used locally:

```bash
pnpm test:e2e
```

The test runner supplies temporary application configuration and an authentication secret. Production credentials are not required for this job.

After the workflow has run successfully:

1. Protect the main branch.
2. Require pull requests.
3. Require the `Build and E2E` status check.
4. Require the branch to be up to date before merging.

Reports are retained according to the workflow's artifact retention setting.

A passing build alone does not verify tenant isolation, cookies, transaction behavior, or soft deletion. Those behaviors are checked by the E2E suite.

---

## 23. Useful development commands

Run both applications:

```bash
pnpm dev
```

Run only the frontend:

```bash
pnpm dev:web
```

Run only the backend:

```bash
pnpm dev:api
```

Generate Prisma:

```bash
pnpm --filter @hotel/api exec prisma generate
```

Validate the schema:

```bash
pnpm --filter @hotel/api exec prisma validate
```

Check migration status:

```bash
pnpm --filter @hotel/api exec prisma migrate status
```

Apply committed migrations:

```bash
pnpm --filter @hotel/api exec prisma migrate deploy
```

Inspect the development database:

```bash
pnpm --filter @hotel/api exec prisma studio
```

Run business mutations through the application API when they must produce application audit events.

Build:

```bash
pnpm build
```

Run browser tests:

```bash
pnpm test:e2e
```

---

## 24. Git exclusions

Include appropriate exclusions in the root `.gitignore`:

```gitignore
node_modules/

**/.next/
**/dist/
**/coverage/

**/.env
**/.env.*
!**/.env.example

apps/api/src/generated/prisma/

**/playwright-report/
**/e2e-results/

.DS_Store
```

Commit:

- Source code.
- Package manifests.
- `pnpm-lock.yaml`.
- Prisma schema.
- Prisma migrations, including custom SQL.
- Environment example files.
- Docker Compose definitions.
- Tests.
- CI workflow.

Generated clients are recreated with `prisma generate`.

---

## 25. Troubleshooting

| Problem | What to check |
|---|---|
| pnpm cannot find a package filter | Package names must be `@hotel/api` and `@hotel/web` |
| Lockfile installation fails | Update dependencies locally and commit the matching lockfile |
| Database connection fails | Docker health, connection URL, and port availability |
| Generated Prisma client is missing | Run `prisma generate` in the API package |
| Backend output is under `dist/src` | Check `rootDir`, `include`, and `outDir` in the build configuration |
| ESM or import errors | Check `"type": "module"`, NodeNext settings, and `.js` local imports |
| Login succeeds but dashboard returns to login | Check rewrites, cookies, frontend origin, and `BETTER_AUTH_URL` |
| Private POST returns `403` | Check both authorization and the request's `Origin` |
| Authentication body handling fails | Mount Better Auth before JSON parsing |
| Hotel administrator cannot open member management | This operation is restricted to super administrators |
| A deleted review remains in the database | Expected soft-delete behavior |
| Restored review is not public | Restore returns it to hidden; publish it separately |
| Public average differs from all-review average | Hidden and deleted reviews are excluded |
| A second review cannot use the same QR | Each invitation permits at most one review |
| Invitation link cannot be recovered | Only its hash is stored; issue a replacement |
| Development seed refuses to run again | It does not overwrite existing demonstration accounts |
| QR link fails on a phone | `localhost` refers to the phone; configure a reachable frontend origin |
| An action is missing from the audit page | Only actions that wrote audit events appear; hotel pages exclude platform-only events |
| E2E startup reports a busy port | Stop processes using ports 3100, 4100, or 55432 |
| CI cannot start Chromium | Install browser system dependencies with `--with-deps` |
| Environment changes appear ineffective | Restart the applications; rebuild Next.js when changing baked-in public configuration |

---

## 26. Current boundaries and remaining work

The supplied implementation covers the core review collection and moderation workflow, administrator invitations, hotel memberships, hotel audit history, and automated test configuration.

The following require additional implementation or operational setup:

- Production bootstrap for the first super administrator.
- Administrator password recovery.
- Email delivery and the email-verification policy.
- Administrator multifactor authentication.
- Global user suspension and platform-role management.
- Hotel editing, suspension, and soft-deletion management screens and endpoints.
- A guest-invitation revocation management interface.
- A platform-wide audit viewer.
- Authentication and operational request logging.
- Request correlation and consistent sensitive-data redaction.
- Shared rate-limit storage for multiple backend instances.
- Production domains, HTTPS, proxy configuration, and cookie verification.
- Database roles separating runtime access from migration privileges.
- Backup and restore procedures.
- Health checks, monitoring, and alerting.
- Production deployment automation.
- A supported embeddable review widget, if required.
- Reservation-system integration, if checkout verification must be automated.

Hotel and user state fields exist in the model, but their presence does not imply that every lifecycle management operation has an implemented UI or API.

Before treating the system as ready for a real hotel, verify the completed implementation with the committed migrations, actual dependency lockfile, automated tests, and the intended deployment environment.