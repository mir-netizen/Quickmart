# OneClick: Pending Tasks

Reference list of everything still open. **Development** is code, business logic and authorization work to finish before deploying. **Production** is infrastructure and go-live work, deliberately left until last.

Last updated: 2027-01-01 (clean slate + Phase 4 without notifications).

---

## Done so far (for context)

- **Phase A:** Cognito-ready authorization layer (Principal, TokenVerifier, central policies); per-user and per-shop data isolation; phone + password and phone OTP login; demo login removed; rename to OneClick (user-visible text only).
- **Phase 3:** UPI payments (shop UPI ID/QR, customer submits UTR, shop confirms/rejects, admin override, unique references, auto-expiry of unpaid UPI orders after 30 min, no hand-over before payment); immutable payment audit trail; receipts; refunds (auto on cancelling a paid order, admin approves, shop records the money sent back, admin partial refunds); merchant self-registration; shop setup (DRAFT → PENDING → APPROVED) with document upload; admin per-document verify/reject; approval blocked until FSSAI + PAN verified; shop suspend; file uploads (local disk, content-sniffed); working admin Payments and Refunds pages; merchant Refunds page.
- **Phase 3 follow-up (2026-12-13):** shop documents optional in the demo, forced in production; shop setup as 4 ordered steps (submit last); readable validation errors; merchants create their own products (name, brand, category, size, stock, price, photo); real figures on merchant dashboard, merchant earnings, admin dashboard and admin analytics (the old ones contained invented numbers); shop ID no longer shown to merchants; a shop that owns products can no longer be deleted by accident (it used to fail half-way).
- **Accounts and product editing (2026-12-13):** forgot/reset password (code to phone); change password (other devices signed out), email and phone (code to the new number); customer account deletion (personal data erased, order history kept anonymously; shop owners and admins can't self-delete); secure first-admin script (`npm run admin:create`); merchants edit their products' name, brand, category, size and photo, and delete products (archived instead if ever ordered); own products' price can now be raised.
- **Clean slate + Phase 4 (2027-01-01):** all seeded demo merchants, shops, customers, catalogue and orders removed (your accounts kept; full backup in `backend/backups/`); seed now creates only categories, coupons and a dev admin; QuickMart → OneClick everywhere (logo, package names, admin email `admin@oneclick.demo`); a live shop that replaces a document goes offline until it's verified (auto back online); platform catalogue retired (no new catalogue products; admin Products page is now moderation: review/hide); payment status badge on the merchant orders list; merchants send an account-closure request, admins close or decline it (closing blocked until orders, payments and refunds are settled); live updates over WebSocket replace the 4-second polling; pages load only their own data (paged products, server cart details, merchant gets only its own shop); reviews UI (rate a delivered order, reviews on the shop page); error screens; demo leftovers removed (reset buttons, hard-coded popular products, fake distance/ETA/rating, fake admin settings and merchant notification toggles); missing images show a placeholder; ESLint configured and clean; unused cookie config removed.
- **Phase 1:** versioned migrations and 27 DB CHECK constraints; transactional checkout (atomic stock reservation, no overselling, idempotent order creation); customer cancellation; coupon rules; validation on all write routes; database errors mapped to proper HTTP errors; structured logging; readiness check; non-breaking dependency fixes.

---

## Development (before deployment)

### After Phase 3: follow-ups

- [ ] **S3 storage provider** for uploads (local disk only today; `STORAGE_PROVIDER=s3` fails loudly). Belongs with deployment.
- [ ] **UPI payment "proof" is manual** by design (the shop checks its account). A payment-gateway or bank-statement reconciliation would automate it later.

### Merchant products

- [ ] **Product photos are served without resizing**; add thumbnails before launch (performance).
- [ ] **ON HOLD (discuss later): restoring archived products** (products deleted after being ordered are archived; there is no "restore" in the UI).

### Accounts and identity

- [ ] **OTP / SMS service (NOT built yet, deliberately deferred).** There is no SMS provider: every one-time code (sign-up confirmation, OTP sign-in, **forgot password**, **changing the phone number**) is printed in the backend terminal instead of being texted. These flows work end-to-end in the demo and will start sending real SMS once a provider (or Cognito) is configured, with no other code changes. Production refuses to start with the console provider.
- [ ] **OTP sign-in gives no hint when the number has no account.** The code is silently not sent and the screen still says "sent". Deliberate (doesn't reveal which numbers are registered), but confusing. Decide on wording (e.g. "If an account exists for this number, we've sent a code") and add a "Create an account" link. *Deferred with the OTP service.*
- [ ] **Email is not verified** (no email service). Emails can be added/changed with the current password but aren't confirmed by a link.

### Phase 4 leftovers

- [ ] **ON HOLD (discuss in detail): Notifications UI** (bell, list, mark as read, possibly sounds/SMS/email). The backend already creates notifications for orders, payments, refunds, shop reviews and closure decisions; nothing shows them yet. Decide what each user type should be told, and how.
- [ ] **Token storage.** Access and refresh tokens live in `localStorage` (exposed to XSS). Decide together with the Cognito migration.
- [ ] **Shop list is still loaded whole at startup** (fine for a hyperlocal launch; page it when shops number in the hundreds). Same for the admin user list (first 100) and order lists (newest 200).
- [ ] **Accessibility**: basics done (labels on controls, alerts, ESLint a11y rules); a full audit with a screen reader is still to do.
- [ ] **Multi-shop merchant UI** (backend already supports selecting a shop via `X-Shop-Id`). Future, when merchants own several shops.
- [ ] **Closed merchant shops** stay in the database as "suspended" for history; there's no screen to fully purge them.

### Backend hardening and cleanup

- [ ] **Search** uses `LIKE '%term%'` (full table scan). Add a FULLTEXT index or a search service when the catalogue grows.
- [ ] **Delivery logic** (deferred by decision): delivery radius check using address coordinates, pickup vs delivery fee rules.
- [ ] **Shop subscriptions:** tables exist, no logic. Needs business rules (plans, renewal, grace period, suspension).
- [ ] **Major dependency upgrades** (breaking, deferred): zod 3→4, Next 15→16, vitest 2→5; plus the Prisma CLI config-loader advisory (build-time only).
- [ ] **Automated tests:** deferred by decision.

### Cognito migration (when an AWS account exists)

- [ ] Implement `CognitoJwtVerifier` (JWKS signature, `iss`, `client_id`, `token_use`) and swap it in `backend/src/auth/local-jwt.ts`.
- [ ] Map Cognito `sub` → `users.externalAuthId`; migrate existing users.
- [ ] Move sign-up, confirmation, password and OTP login to Cognito, with real SMS delivery.
- [ ] Remove the local identity provider: `passwordHash`, `sessions`, `otp_challenges`, and the local `/auth` routes except `/auth/me`.

---

## Production (last, after development is complete)

### Infrastructure (AWS)

- [ ] Dockerfiles for backend and frontend (multi-stage, non-root, health check).
- [ ] VPC with public/private subnets and security groups; ALB with HTTPS (ACM certificate); DNS.
- [ ] ECS Fargate for the API (2+ tasks); S3 + CloudFront (or ECS) for the frontend.
- [ ] RDS MySQL 8.0: Multi-AZ, automated backups, point-in-time recovery, least-privilege app user, private network only.
- [ ] ElastiCache Redis: shared rate-limit store and Socket.IO adapter (both are in-memory today, so per-instance).
- [ ] Secrets Manager for `DATABASE_URL`, `JWT_SECRET` and provider keys.
- [ ] AWS WAF on the ALB/CloudFront.
- [ ] Real SMS provider for OTP (production refuses `OTP_PROVIDER=console`).

### Configuration

- [ ] **Shop document verification is OFF for the demo** (`REQUIRE_SHOP_DOCUMENTS=false` in `backend/.env`). Production always requires verified FSSAI + PAN before a shop is approved; the server refuses to start in production with it switched off. Remove the line from the production config.

- [ ] Separate dev / staging / production environments and config.
- [ ] `NODE_ENV=production`, correct `CORS_ALLOWED_ORIGINS`, `TRUST_PROXY_HOPS` (number of proxies in front of the API), rate-limit values.
- [ ] Frontend security headers (CSP, HSTS) in `next.config.ts`.

### Database go-live

- [ ] The local MySQL database and user are still named `quickmart` (internal only; renaming means moving the data). Create the production database as `oneclick`.

- [ ] Run `prisma migrate deploy` from the pipeline. Never `db push` and never the demo seed (the seed wipes all data and refuses to run in production).
- [ ] One-time production bootstrap: create the first admin with `npm run admin:create -- --name "…" --phone …` (prints a one-time password, or set `ADMIN_PASSWORD`); load the real categories and products. Remove the demo admin.
- [ ] Backup retention, a tested restore procedure, and agreed RPO/RTO.

### CI/CD and operations

- [ ] GitHub Actions: install, typecheck, dependency audit, build images, migrate, deploy to staging, manual approval to production, rollback procedure.
- [ ] CloudWatch: structured JSON logs (already emitted by the API), metrics, alarms (5xx rate, latency, DB connections/CPU, task health), with `/health/ready` used by the load balancer.
- [ ] Business monitoring: order failures, stuck pending payments, stock inconsistencies.
