# OneClick: Pending Tasks

Reference list of everything still open. **Development** is code, business logic and authorization work to finish before deploying. **Production** is infrastructure and go-live work, deliberately left until last.

Last updated: 2026-12-13 (after accounts + product editing).

---

## Done so far (for context)

- **Phase A:** Cognito-ready authorization layer (Principal, TokenVerifier, central policies); per-user and per-shop data isolation; phone + password and phone OTP login; demo login removed; rename to OneClick (user-visible text only).
- **Phase 3:** UPI payments (shop UPI ID/QR, customer submits UTR, shop confirms/rejects, admin override, unique references, auto-expiry of unpaid UPI orders after 30 min, no hand-over before payment); immutable payment audit trail; receipts; refunds (auto on cancelling a paid order, admin approves, shop records the money sent back, admin partial refunds); merchant self-registration; shop setup (DRAFT → PENDING → APPROVED) with document upload; admin per-document verify/reject; approval blocked until FSSAI + PAN verified; shop suspend; file uploads (local disk, content-sniffed); working admin Payments and Refunds pages; merchant Refunds page.
- **Phase 3 follow-up (2026-12-13):** shop documents optional in the demo, forced in production; shop setup as 4 ordered steps (submit last); readable validation errors; merchants create their own products (name, brand, category, size, stock, price, photo); real figures on merchant dashboard, merchant earnings, admin dashboard and admin analytics (the old ones contained invented numbers); shop ID no longer shown to merchants; a shop that owns products can no longer be deleted by accident (it used to fail half-way).
- **Accounts and product editing (2026-12-13):** forgot/reset password (code to phone); change password (other devices signed out), email and phone (code to the new number); customer account deletion (personal data erased, order history kept anonymously; shop owners and admins can't self-delete); secure first-admin script (`npm run admin:create`); merchants edit their products' name, brand, category, size and photo, and delete products (archived instead if ever ordered); own products' price can now be raised.
- **Phase 1:** versioned migrations and 27 DB CHECK constraints; transactional checkout (atomic stock reservation, no overselling, idempotent order creation); customer cancellation; coupon rules; validation on all write routes; database errors mapped to proper HTTP errors; structured logging; readiness check; non-breaking dependency fixes.

---

## Development (before deployment)

### After Phase 3: follow-ups

- [ ] **Existing demo shops have no PAN document** (only matters once documents are required, i.e. in production or with `REQUIRE_SHOP_DOCUMENTS=true`) (the old seed only created GST + FSSAI). They keep selling, but if one is suspended it can't be re-approved until its owner uploads a PAN and an admin verifies it. Re-seeding fixes the demo data (the seed now creates PAN + FSSAI and a demo UPI ID for approved shops).
- [ ] **Existing demo shops have no UPI ID/QR**, so customers can only pick cash there until each merchant sets it up in *Shop Setup & UPI*.
- [ ] **Stale unpaid UPI demo orders** older than 30 minutes are cancelled automatically by the expiry job when the backend starts. This is intended behaviour.
- [ ] **Replacing a document on an already-approved shop** sends it back to review but does not take the shop offline. Decide whether it should.
- [ ] **S3 storage provider** for uploads (local disk only today; `STORAGE_PROVIDER=s3` fails loudly). Belongs with deployment.
- [ ] **UPI payment "proof" is manual** by design (the shop checks its account). A payment-gateway or bank-statement reconciliation would automate it later.
- [ ] **Merchant orders list** doesn't show payment status yet; merchants see it on each order's page.

### Merchant products

- [ ] **The platform catalogue still exists** (demo shops use it; admins can add to it). The merchant "pick from catalogue" screen was removed; decide whether to offer it again as an optional shortcut.
- [ ] **Product photos are served without resizing**; add thumbnails before launch (performance).
- [ ] **Archived products** (deleted after being ordered) can't be restored from the UI yet.

### Accounts and identity

- [ ] **OTP / SMS service (NOT built yet, deliberately deferred).** There is no SMS provider: every one-time code (sign-up confirmation, OTP sign-in, **forgot password**, **changing the phone number**) is printed in the backend terminal instead of being texted. These flows work end-to-end in the demo and will start sending real SMS once a provider (or Cognito) is configured, with no other code changes. Production refuses to start with the console provider.
- [ ] **OTP sign-in gives no hint when the number has no account.** The code is silently not sent and the screen still says "sent". Deliberate (doesn't reveal which numbers are registered), but confusing. Decide on wording (e.g. "If an account exists for this number, we've sent a code") and add a "Create an account" link. *Deferred with the OTP service.*
- [ ] **Email is not verified** (no email service). Emails can be added/changed with the current password but aren't confirmed by a link.
- [ ] **Closing a shop owner's account** is done by the platform (merchants can't self-delete); there is no admin screen for it yet.

### Phase 4: Real-time and frontend

- [ ] **WebSocket client in the frontend.** Replace the 4-second polling in the merchant and admin portals, with reconnection and refetch-on-reconnect.
- [ ] **Notifications UI** (bell, list, mark as read). The backend creates them for orders, payments, refunds and shop reviews; the frontend doesn't show them yet.
- [ ] **Reviews UI** (the backend exists).
- [ ] **Data loading.** The app downloads every shop, product and listing on startup and blocks rendering until it's done. Move to per-page, paginated fetching. `GET /listings` and the catalogue are unpaginated (catalogue capped at 2000).
- [ ] **Remaining invented/demo values outside the dashboards:** shop "distance" and ETA come from seed data, not real locations; check other pages for hard-coded figures.
- [ ] **Remove remaining demo UI:** "Reset demo" buttons and texts (customer, merchant and admin settings); hardcoded popular product ids and `shop-01` on the customer home page (use `/catalog/products/popular`).
- [ ] **Token storage.** Access and refresh tokens live in `localStorage` (exposed to XSS). Decide on the approach together with the Cognito migration.
- [ ] **Error boundaries, loading/empty states, accessibility pass.**
- [ ] **ESLint isn't configured** (`next lint` asks interactively). Set it up.
- [ ] **Multi-shop merchant UI** (backend already supports selecting a shop via `X-Shop-Id`). Future, when merchants own several shops.

### Backend hardening and cleanup

- [ ] **Search** uses `LIKE '%term%'` (full table scan). Add a FULLTEXT index or a search service when the catalogue grows.
- [ ] **Delivery logic** (deferred by decision): delivery radius check using address coordinates, pickup vs delivery fee rules.
- [ ] **Shop subscriptions:** tables exist, no logic. Needs business rules (plans, renewal, grace period, suspension).
- [ ] **Unused config/dependency:** `COOKIE_DOMAIN`, `COOKIE_SECURE` and `cookie-parser` are no longer used. Remove them.
- [ ] **Seed data quirk:** shop-01's phone (`08040001001`) has 11 digits and fails the new 10-digit validation when the merchant edits the shop.
- [ ] **Legacy `card` payment method** may exist on old orders. New orders only accept `upi` / `cod`.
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

- [ ] Run `prisma migrate deploy` from the pipeline. Never `db push` and never the demo seed (the seed wipes all data and refuses to run in production).
- [ ] One-time production bootstrap: create the first admin with `npm run admin:create -- --name "…" --phone …` (prints a one-time password, or set `ADMIN_PASSWORD`); load the real categories and products. Remove the demo admin.
- [ ] Backup retention, a tested restore procedure, and agreed RPO/RTO.

### CI/CD and operations

- [ ] GitHub Actions: install, typecheck, dependency audit, build images, migrate, deploy to staging, manual approval to production, rollback procedure.
- [ ] CloudWatch: structured JSON logs (already emitted by the API), metrics, alarms (5xx rate, latency, DB connections/CPU, task health), with `/health/ready` used by the load balancer.
- [ ] Business monitoring: order failures, stuck pending payments, stock inconsistencies.
