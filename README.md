# Postrr

Production-ready social blog and media platform (Next.js App Router, TypeScript, Tailwind CSS, Prisma, PostgreSQL, Auth.js/NextAuth). Phase 1 is designed for 10,000+ Google OAuth users and deploys to Netlify.

## Local setup

1. Install [Node.js 20+](https://nodejs.org/) and PostgreSQL 15+.
2. Clone this repo and install dependencies:

```bash
npm install
```

3. Copy environment variables and fill in Google OAuth + database values:

```bash
copy .env.example .env
```

4. Create the database, run the migration, and seed demo users:

```bash
npx prisma migrate deploy
npx prisma db seed
```

5. Start the app:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Sign in with Google, or enable test login for Playwright:

```
AUTH_TEST_LOGIN=true
NEXT_PUBLIC_AUTH_TEST_LOGIN=true
TEST_LOGIN_SECRET=a-long-random-secret
```

Seeded users: `alice@postrr.dev`, `bob@postrr.dev`, `cara@postrr.dev`, `mod@postrr.dev`, `admin@postrr.dev`.

### Google OAuth

In Google Cloud Console, create an OAuth client (Web) with:

- Authorized JavaScript origin: `http://localhost:3000`
- Redirect URI: `http://localhost:3000/api/auth/callback/google`

Each Google account can link to only one Postrr user. Roles are stored on `User.role` and are never accepted from client payloads.

### Object storage

- `STORAGE_DRIVER=mongodb` stores media in MongoDB GridFS. Set `MONGODB_URI` (or use a MongoDB `DATABASE_URL`) and optionally `MONGODB_DB`.
- `STORAGE_DRIVER=local` writes to `storage/uploads`.
- `STORAGE_DRIVER=s3` issues 60-second presigned PUT URLs. Completing an upload always re-reads magic bytes server-side. Max size is 100MB. Allowed MIME types: JPEG, PNG, WebP, GIF, MP4, WebM.

Chat message bodies and media files use MongoDB; account, conversation membership, and social data continue to use the Prisma database. MongoDB chat collections create indexes for conversation timeline and unread message queries.

## Tests

```bash
npm test
npx playwright install
npm run test:e2e
```

Unit tests cover RBAC (no role escalation), media magic-byte checks, and cursor encoding. Playwright covers unauthenticated gating, 401s on APIs, and (when test login is enabled) post creation, follow/like/comment, and group chat.

## Netlify deployment

1. Provision PostgreSQL (Neon, Supabase, or Railway) and an S3-compatible bucket (Cloudflare R2, AWS S3, or MinIO).
2. Create a Netlify site from this repository.
3. Set environment variables from `.env.example`. Use your production `NEXTAUTH_URL` (the Netlify URL) and a strong `NEXTAUTH_SECRET`. Keep `AUTH_TEST_LOGIN=false`.
4. Google redirect URI: `https://<your-site>.netlify.app/api/auth/callback/google`.
5. Build command (already in `netlify.toml`): `npx prisma migrate deploy && npm run build`.
6. Deploy. Confirm `https://<your-site>.netlify.app/api/health` returns `{ "ok": true }`.

The Next.js Runtime plugin (`@netlify/plugin-nextjs`) is declared in `netlify.toml`.

## Phase 2 / 3 scaling checklist

- **Phase 2:** Redis (or Upstash) for rate limits and session cache; CDN in front of media; pg_trgm or Meilisearch for search; background job for virus/malware scanning; read replica for feed queries; image variants (webp + srcset).
- **Phase 3:** Swap the `lib/realtime.ts` transport to a WebSocket provider (Ably, Pusher, or a dedicated Node gateway); split media upload to a dedicated worker; shard notifications; add observability (OpenTelemetry) and abuse graph analysis.

## Authz notes

- HttpOnly, SameSite=Lax session cookies (`secure` in production).
- CSRF: Auth.js cookies plus same-origin checks on mutating API routes.
- CSP and security headers in `middleware.ts` and `netlify.toml`.
- `sanitizeProfileInput` strips `role`, `id`, and `email` from every profile update. Only `PATCH /api/admin/users/:id/role` (ADMIN) can change roles, and it writes an `AuditLog` row.
