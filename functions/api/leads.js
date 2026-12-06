// Talks to Neon Postgres over its HTTP query endpoint, so the function needs no
// driver, no TCP connection and no build step.

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

function connectionString(env) {
  const value = env.DATABASE_URL || env.POSTGRES_URL || env.DATABASE_URL_UNPOOLED;
  if (!value) throw new Error('DATABASE_URL is not set');
  return value;
}

async function query(env, text, params = []) {
  const url = new URL(connectionString(env));
  const response = await fetch(`https://${url.host}/sql`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Neon-Connection-String': connectionString(env),
    },
    body: JSON.stringify({ query: text, params }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.message || payload.error || `Neon returned ${response.status}`);
  }
  return payload.rows || [];
}

async function ensureSchema(env) {
  await query(
    env,
    `CREATE TABLE IF NOT EXISTS leads (
       id serial PRIMARY KEY,
       name text NOT NULL,
       email text NOT NULL,
       message text NOT NULL,
       created_at timestamptz NOT NULL DEFAULT now()
     )`,
  );
}

export async function onRequestGet({ env }) {
  try {
    await ensureSchema(env);
    const leads = await query(
      env,
      'SELECT id, name, message, created_at FROM leads ORDER BY created_at DESC LIMIT 6',
    );
    return json({ leads });
  } catch (error) {
    return json({ error: 'Could not load requests.', detail: error.message }, 500);
  }
}

export async function onRequestPost({ request, env }) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Send JSON.' }, 400);
  }

  const name = String(body?.name ?? '').trim();
  const email = String(body?.email ?? '').trim();
  const message = String(body?.message ?? '').trim();

  if (!name || !email || !message) {
    return json({ error: 'Name, email and message are all required.' }, 400);
  }
  if (!EMAIL.test(email)) {
    return json({ error: 'That email address does not look right.' }, 400);
  }
  if (name.length > 120 || email.length > 160 || message.length > 2000) {
    return json({ error: 'That is longer than the form allows.' }, 400);
  }

  try {
    await ensureSchema(env);
    const rows = await query(
      env,
      'INSERT INTO leads (name, email, message) VALUES ($1, $2, $3) RETURNING id, name, message, created_at',
      [name, email, message],
    );
    return json({ lead: rows[0] }, 201);
  } catch (error) {
    return json({ error: 'Could not save that right now.', detail: error.message }, 500);
  }
}
