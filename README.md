# SCRAZ Platform

The SCRAZ website and community-accountability platform, built with Node.js, Express, and PostgreSQL. It includes public information pages, a public community dashboard, a business reporting portal, and a role-protected administrator portal.

## Requirements

- Node.js 22 or newer
- PostgreSQL 14 or newer
- npm (included with Node.js)

## Run locally

1. Install dependencies:

   ```sh
   npm ci
   ```

2. Create a PostgreSQL database named `scraz` and copy `.env.example` to `.env`. Update `DATABASE_URL` with the local database credentials. For example:

   ```text
   DATABASE_URL=postgres://postgres:your-local-password@localhost:5432/scraz
   ```

3. Set unique local secrets in `.env`. `SESSION_SECRET` must be at least 32 bytes. `ADMIN_PASSWORD` must be at least 12 characters and no more than 72 UTF-8 bytes. Do not use the example values in a hosted environment.

4. Start the server:

   ```sh
   npm start
   ```

   The server applies the database schema automatically at startup and listens on `http://localhost:3000` by default. You can also apply the schema explicitly with `npm run db:migrate`. Set `PORT` in `.env` to use another port.

5. Open `http://localhost:3000`. The administrator account is created or updated from `ADMIN_EMAIL` and `ADMIN_PASSWORD` at each server start. Use those credentials on the Admin Login page.

For iterative development, run `npm run dev` to restart the server when backend files change.

## Deploy to Render

This repository includes a Render Blueprint in `render.yaml` that provisions a Node web service and PostgreSQL database.

1. Push the repository to GitHub and create a new Blueprint deployment in Render from that repository.
2. Review the service and database plans shown by Render before provisioning; plan availability and pricing can change.
3. Set `ADMIN_EMAIL` to the desired administrator email. Render generates `ADMIN_PASSWORD` and `SESSION_SECRET`; retrieve and store the generated administrator password securely before signing in. Replace it with a strong password after first access by updating the environment value in Render. The application syncs the configured administrator credentials at startup.
4. Deploy. The Blueprint runs `npm ci`, applies migrations before deployment, and starts the app with `npm start`. The app also checks/applies the schema at startup.
5. Confirm the deployment is healthy at `/api/health`, then test business registration, sign-in, report submission, admin review, and public dashboard updates on the hosted URL.

The Blueprint uses Render's internal database connection with `DATABASE_SSL=false`. If connecting to a PostgreSQL provider that requires SSL, set `DATABASE_SSL=true`. Keep `SESSION_SECRET`, `ADMIN_PASSWORD`, and database credentials in the hosting provider's secret environment settings, never in source control.

## Application workflows

- Businesses register and sign in, submit impact reports, attach an optional HTTP(S) evidence URL, and see review results.
- Administrators sign in with the configured admin account, review or reject impact reports, and publish, fulfill, or reject community needs.
- Community members can submit a need without an account. Submissions remain private until reviewed.
- The public dashboard shows published and fulfilled needs and a compliance leaderboard based on the percentage of each participating business's submitted reports approved by SCRAZ. This is a review metric, not a legal-compliance certification.

## Validation

Run the API integration tests and checks with:

```sh
npm test
node --check server.js
node --check public/main.js
npm audit
```

The integration tests use `pg-mem` and do not require a running PostgreSQL server. To exercise the deployed service or run it locally, use a real PostgreSQL database.

## Current service boundaries

- Evidence is stored as a validated HTTP(S) link; file uploads and evidence-file storage are not implemented.
- The platform does not send email notifications. Contact details on the site are informational.
- Business registrations are available to the public; administrator access is not self-service and must use the configured credentials.
