import { neon } from '@neondatabase/serverless';

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

function client(env) {
  const connectionString = env.DATABASE_URL || env.POSTGRES_URL || env.DATABASE_URL_UNPOOLED;
  if (!connectionString) throw new Error('DATABASE_URL is not set');
  return neon(connectionString);
}

async function ensureSchema(sql) {
  await sql`
    CREATE TABLE IF NOT EXISTS leads (
      id serial PRIMARY KEY,
      name text NOT NULL,
      email text NOT NULL,
      message text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    )
  `;
}

export async function onRequestGet({ env }) {
  try {
    const sql = client(env);
    await ensureSchema(sql);
    const leads = await sql`
      SELECT id, name, message, created_at
      FROM leads
      ORDER BY created_at DESC
      LIMIT 6
    `;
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
    const sql = client(env);
    await ensureSchema(sql);
    const rows = await sql`
      INSERT INTO leads (name, email, message)
      VALUES (${name}, ${email}, ${message})
      RETURNING id, name, message, created_at
    `;
    return json({ lead: rows[0] }, 201);
  } catch (error) {
    return json({ error: 'Could not save that right now.', detail: error.message }, 500);
  }
}
