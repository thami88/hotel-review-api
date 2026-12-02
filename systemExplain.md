Explain it in this order: **the problem → the architecture → a guest’s journey → security and reliability → tradeoffs**. The panel will learn more from your decisions than from a list of technologies.

Use “I designed” for planned features and “I implemented” only for features you have working.

**1. Start with this 90-second explanation**

> “I designed a multi-tenant hotel review platform. Each hotel can issue a QR invitation when a guest checks out. The guest scans it and submits their name, a star rating, and a comment without creating an account.
>
> Hotels can display published reviews and rating summaries on their own websites through a public API. Hotel administrators can moderate their hotel’s reviews, while a platform administrator can manage all hotels.
>
> The frontend uses Next.js, the backend uses NestJS, and PostgreSQL stores the data through Prisma. I organized the frontend and backend in a pnpm monorepo. The backend is a modular monolith with separate modules for authentication, hotels, invitations, reviews, and auditing.
>
> The main engineering challenges are tenant isolation, preventing duplicate submissions, and preserving moderation history. I address these through backend authorization, expiring single-use invitations, database constraints, transactions, soft deletion, and audit records.
>
> My testing strategy exercises the complete browser-to-database flow, including attempts to access another hotel’s data, conflicting moderation changes, and failures when writing audit records.”

**2. Draw a small architecture diagram**

```mermaid
flowchart LR
    G[Guest scans QR] --> N[Next.js frontend]
    A[Hotel and platform administrators] --> N
    N --> B[NestJS API]
    W[Hotel websites] -->|Public review API| B
    B --> P[(PostgreSQL)]
```

Then explain:

> “Next.js handles the guest forms and administrator dashboards. NestJS owns the business rules, authorization, and database operations. Hotel websites consume a restricted public API.”

Clarify one important detail:

> “Each hotel sees a separate logical dashboard, but all hotels use the same application. I don’t deploy a separate backend for every hotel.”

**3. Walk through one guest review**

Describe the flow as a short story:

1. An authorized administrator creates a checkout invitation.
2. The backend generates a random token and stores its hash, hotel association, and expiry.
3. The QR contains the review-page URL with that token.
4. The guest opens the form and submits their review.
5. The backend validates the invitation and derives the hotel from it.
6. A database transaction creates the review, consumes the invitation, and records the audit events.

Your strongest explanation here is:

> “The guest doesn’t choose which hotel receives the review. The backend derives that from the invitation, so changing a request body cannot redirect the review to another hotel.”

If asked about duplicates:

> “The database permits one review per invitation. A submission identifier also makes retries safe: repeating the same submission returns success without creating another review.”

**4. Explain the main design decisions**

| Decision | How to explain it |
|---|---|
| Next.js frontend | “It gives me routing, server-rendered dashboard pages, and interactive forms in one frontend framework.” |
| NestJS backend | “Modules, dependency injection, guards, and validation help organize business rules consistently.” |
| PostgreSQL | “The system has relational data and needs transactions, foreign keys, and uniqueness constraints.” |
| Prisma | “It provides typed database access and versioned migrations. I still use SQL for database protections where needed.” |
| pnpm monorepo | “Frontend and backend changes can be reviewed together, with one dependency lockfile and consistent commands.” |
| Modular monolith | “The domains are separated in code while deployment and transactions remain straightforward.” |

For the microservices question:

> “At this stage, the features share data and transaction boundaries. Microservices would introduce network failures, distributed transactions, and additional operations work. I would consider extracting a service when independent scaling or team ownership justifies it.”

**5. Prepare for these technical questions**

**“How do you stop Hotel A from accessing Hotel B’s reviews?”**

> “Hotel-owned records include a hotel ID. A membership connects a user to the hotels they administer. The backend checks the authenticated user, current membership, and the requested resource’s hotel. Database queries are scoped accordingly. Hiding a button in the frontend is only a usability measure.”

Mention that the super-admin role provides explicitly authorized cross-hotel access.

**“Why soft delete?”**

> “Deletion sets fields such as `deletedAt`, `deletedBy`, and `deleteReason`. The review remains available for investigation and restoration. Public queries exclude deleted reviews.”

Also explain:

> “Restoring a deleted review returns it to hidden status, so an administrator must deliberately publish it again.”

**“How do you guarantee audit history?”**

> “The business change and its audit event are written in the same transaction. If the audit write fails, the business change rolls back. Audit records capture the actor, hotel, action, affected entity, time, reason, and relevant before-and-after values.”

Distinguish the two kinds of logs:

- **Audit records:** who changed business data and why.
- **Operational logs:** errors, request timing, and application diagnostics.

Avoid claiming that every read, login, or HTTP request is audited unless you have implemented that coverage.

**“What if two administrators edit the same review?”**

> “Each review has a version number. The client submits the version it saw. The backend updates only when that version still matches. A stale request receives a conflict response and must reload.”

**“Can anyone who receives the QR submit a review?”**

> “Possession of a valid invitation authorizes submission. Expiry and single-use enforcement limit reuse, but the QR does not independently prove identity or a completed stay. Stronger verification would require integration with the hotel’s reservation or checkout system.”

**“How is the public rating calculated?”**

> “The rating summary uses published, non-deleted reviews for that hotel. The public API exposes only display fields, rather than internal moderation details or invitation tokens.”

**6. Explain testing using failure scenarios**

Instead of saying “I have ten tests,” say:

> “I test the important promises the system makes.”

Give these examples:

- Hotel A cannot read or modify Hotel B’s records.
- Repeating a guest submission creates one review.
- Hidden and deleted reviews disappear from public results.
- Soft deletion preserves the original review.
- A revoked membership loses access within an existing session.
- A stale moderation request cannot overwrite a newer decision.
- Failure to write an audit record rolls back the moderation change.

Then mention that GitHub Actions runs the build and browser suite on pull requests. Be clear about whether you have actually observed that pipeline pass.

**7. Finish with a realistic improvement plan**

> “Before production, I would prioritize deployment configuration, database backup and restore testing, monitoring, and shared rate-limit storage if we run multiple API instances. I would also agree on a clear moderation policy, because hiding reviews changes the publicly displayed rating.”

The strongest theme to carry through the interview is: **you designed around tenant isolation, trustworthy review submission, and accountable moderation—and you can explain how the database and tests enforce those promises.**