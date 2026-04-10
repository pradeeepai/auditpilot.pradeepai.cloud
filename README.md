# AuditPilot

Web app for AWS security and compliance scanning: run scans against your accounts, review findings by category and severity, track trends, and follow remediation guidance.

**Stack:** Express 5 · React 18 · Vite · TypeScript · Tailwind CSS · TanStack Query · Supabase (data)

## Prerequisites

- **Node.js** 20+ (matches the repo’s TypeScript tooling)
- **npm** or **yarn**
- **Supabase** project (optional for local dev if defaults in code are used; production should always use env vars)

## Quick start

```bash
npm install
npm run dev
```

The server listens on **port 5000** by default (`PORT` overrides). Open the app in your browser at the URL shown in the terminal (typically `http://localhost:5000`).

In development, Vite is integrated so the API and client hot-reload together.

## Scripts

| Command        | Description |
|----------------|-------------|
| `npm run dev`  | Start the Express app with Vite middleware (development). |
| `npm run build`| Build the client (Vite → `dist/public`) and bundle the server (`dist/index.cjs`). |
| `npm start`    | Run the production bundle (`NODE_ENV=production`). |
| `npm run check`| Typecheck the whole project with `tsc`. |

## Environment variables

| Variable | Purpose |
|----------|---------|
| `PORT` | HTTP port (default `5000`). |
| `SUPABASE_URL` | Supabase project URL. |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service role key (server-side only; keep secret). |

If unset, the app may fall back to values in `server/supabase.ts`. For any shared or deployed environment, **set these explicitly** and avoid committing secrets.

## Authentication

Login is handled in `server/auth.ts`: allowed users are defined there. Adjust the allowed email/password list (or replace with your own auth) before production use. API routes under `/api/*` require a `Bearer` token from `/api/auth/login`.

## Project layout

```
auditpilot-source/
├── client/          # React SPA (Vite root)
├── server/          # Express API, scanners, auth, static serving
├── shared/          # Shared types/schemas (e.g. Zod)
├── script/          # Production build script
└── dist/            # Build output (generated)
```

- **Client:** `client/src` — pages (Dashboard, Scan, Results, Checklist, etc.), UI components, hash-based routing (`wouter`).
- **Server:** `server/index.ts` — HTTP server, auth, API registration, dev Vite vs production static assets.
- **Shared:** `shared/schema.ts` — checklist and scan types used by both sides.

## Production build

```bash
npm run build
NODE_ENV=production npm start
```

The build outputs the static client under `dist/public` and a single server entry at `dist/index.cjs`.

## Theming

The UI supports multiple themes (including dark). Theme choice can be persisted via the hash query string (see `client/src/components/ThemeSwitcher.tsx`) when local storage is unavailable (e.g. embedded iframes).

## License

MIT (see `package.json`).
