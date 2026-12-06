# kodgrid-demo

A small, real Kodgrid build: a landing page with a project-request form whose submissions go into a Neon Postgres database and come straight back out in the "Latest requests" column. Nothing is faked; that list is a `SELECT` on the database.

**Live:** https://kodgrid-demo.pages.dev

## What it is

- One page: hero, a request form (name, email, what they need built), and the six latest requests.
- The form posts JSON to `/api/leads`; the function validates it, inserts a row and returns it.
- The page reloads the list from the same endpoint after a successful submit.

## Stack

- Static HTML, CSS and a little vanilla JS. No framework, no build step.
- Cloudflare Pages for hosting, with a Pages Function (`functions/api/leads.js`) as the API.
- Neon Postgres, reached over Neon's HTTPS query endpoint with plain `fetch`. No driver, no TCP connection, no pool.

## How the database is wired

The function reads the connection string from the Pages environment (`DATABASE_URL`, falling back to `POSTGRES_URL` or `DATABASE_URL_UNPOOLED`). Each query is one HTTPS `POST` to `https://<your-neon-host>/sql`, with the connection string in the `Neon-Connection-String` header and the SQL plus its parameters in the JSON body:

```js
const response = await fetch(`https://${new URL(conn).host}/sql`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'Neon-Connection-String': conn },
  body: JSON.stringify({ query: 'INSERT INTO leads (name, email, message) VALUES ($1, $2, $3)', params: [name, email, message] }),
});
```

That is why the build needs no `npm install`: the deployed function has zero dependencies.

Schema is created on first use: `ensureSchema()` runs `CREATE TABLE IF NOT EXISTS leads (...)` before any read or write, so a brand new database needs no manual migration step.

```sql
CREATE TABLE leads (
  id serial PRIMARY KEY,
  name text NOT NULL,
  email text NOT NULL,
  message text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
```

Every query sends its values as parameters (`$1`, `$2`, `$3`), never spliced into the SQL text.

## Routes

- `GET /` — the page.
- `GET /api/leads` — the six latest requests as JSON.
- `POST /api/leads` — validates and inserts one request; `201` with the row, or `400` with a readable error.

## How it deploys

1. Cloudflare Pages is connected to this repository (`main` branch).
2. No build command; the output directory is the repository root. Pages skips `npm install` when there is no build command, which is fine here because the function has no dependencies.
3. `functions/` is picked up automatically as Pages Functions.
4. `DATABASE_URL` is set as a secret in the Pages project's production environment, pointing at the Neon project `kodgrid-demo` (pooled connection string).
5. Every push to `main` redeploys.

## Running it locally

```bash
npx wrangler pages dev . --binding DATABASE_URL="postgres://..."
```

Open the printed URL, submit the form, watch the row appear.

## Structure

```
index.html              the page: hero, form, latest requests
styles.css              all styling
functions/api/leads.js  Pages Function: GET list, POST insert, schema bootstrap
```
