import { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';

/**
 * Runs the real migrations in an embedded PostgreSQL, with stand-ins for what
 * Supabase provides: roles, auth schema and its generous default privileges.
 */
const SUPABASE = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth; grant usage on schema auth, public to anon, authenticated, service_role;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.sub', true), '')::uuid $$;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;`;

const migrations = import.meta.glob<string>('../supabase/migrations/*.sql', { query: '?raw', import: 'default', eager: true });

const ADMIN = '00000000-0000-0000-0000-00000000000a';
const USER = '00000000-0000-0000-0000-00000000000b';
type Role = 'anon' | 'user' | 'admin' | 'service';
let db: PGlite;

/** Runs as a given visitor, then forgets every change. */
async function as<T = Record<string, unknown>>(role: Role, ...queries: string[]): Promise<{ rows: T[]; affected: number }> {
  await db.exec('begin');
  try {
    await db.exec(`set local role ${{ anon: 'anon', user: 'authenticated', admin: 'authenticated', service: 'service_role' }[role]}; set local request.jwt.sub = '${role === 'admin' ? ADMIN : role === 'user' ? USER : ''}'`);
    let last;
    for (const q of queries) last = await db.query<T>(q);
    return { rows: last!.rows, affected: last!.affectedRows ?? 0 };
  } finally {
    await db.exec('rollback');
  }
}

const quote = (over: Record<string, unknown> = {}) => ({
  requestKey: '11111111-1111-4111-8111-111111111111', customerName: 'Youssef', phone: '0612345678', city: 'Sidi Slimane', deliveryRequired: true, deliveryZone: null,
  contactMethod: 'whatsapp', projectType: 'construction', message: null, language: 'fr', items: [{ productId: 'madrier', quantity: 20 }], ...over,
});
const submit = (q: unknown, ip = 'ip1') => db.query<{ ref: string }>('select public.submit_quote($1, $2) as ref', [JSON.stringify(q), ip]).then((r) => r.rows[0].ref);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(SUPABASE);
  for (const file of Object.keys(migrations).sort()) await db.exec(migrations[file]);
  await db.exec(`
    insert into auth.users values ('${ADMIN}'), ('${USER}');
    insert into public.admin_profiles (user_id) values ('${ADMIN}');
    insert into public.business_settings (business_name) values ('Dépôt');
    insert into public.products (id, slug, category, name_fr, price, price_type, active) values
      ('madrier', 'madrier', 'construction', 'Madrier', 45, 'fixed', true),
      ('planche', 'planche', 'construction', 'Planche', null, 'on_quote', true),
      ('retire', 'retire', 'construction', 'Retiré', null, 'on_quote', false)`);
}, 60_000);

describe('row level security', () => {
  it('is enabled on every table', async () => {
    const r = await db.query("select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity");
    expect(r.rows).toEqual([]);
  });

  it.each(['anon', 'user'] as const)('%s reads the public catalogue only', async (role) => {
    expect((await as(role, 'select id from products order by id')).rows).toEqual([{ id: 'madrier' }, { id: 'planche' }]);
    expect((await as(role, 'select * from categories')).rows).toHaveLength(4);
    expect((await as(role, 'select * from business_settings')).rows).toHaveLength(1);
  });

  it.each(['anon', 'user'] as const)('%s changes nothing', async (role) => {
    const attempts = [
      "insert into products (id, slug, category, name_fr) values ('x', 'x', 'construction', 'X')",
      "update products set price = 1 where id = 'madrier'",
      'delete from products',
      "update categories set name_fr = 'X'",
      "update business_settings set whatsapp = '212600000000'",
      `insert into admin_profiles (user_id) values ('${USER}')`,
      "insert into quote_requests (reference) values ('x')",
      "update quote_requests set status = 'refused'",
    ];
    for (const sql of attempts) expect(await as(role, sql).then((r) => r.affected, () => 0), sql).toBe(0);
    await expect(as(role, "select public.submit_quote('{}', 'x')")).rejects.toThrow(/permission denied for function/);
  });

  it('keeps quote requests away from anyone but an administrator', async () => {
    await submit(quote());
    for (const t of ['quote_requests', 'quote_request_items', 'quote_attempts']) await expect(as('anon', `select * from ${t}`), t).rejects.toThrow(/permission denied/);
    expect((await as('user', 'select * from quote_requests')).rows).toEqual([]);
    expect((await as('user', 'select * from quote_request_items')).rows).toEqual([]);
    expect((await as('user', 'select * from admin_profiles')).rows).toEqual([]);
    expect((await as('admin', 'select * from quote_requests')).rows).toHaveLength(1);
  });

  it('lets an administrator manage the catalogue and follow requests up', async () => {
    expect((await as('admin', 'select id from products')).rows).toHaveLength(3);
    expect((await as('admin', "insert into products (id, slug, category, name_fr) values ('x', 'x', 'construction', 'X')")).affected).toBe(1);
    expect((await as('admin', "update products set active = false where id = 'madrier'")).affected).toBe(1);
    expect((await as('admin', "update business_settings set phone = '05'")).affected).toBe(1);
    expect((await as('admin', "update quote_requests set status = 'quoted'")).affected).toBe(1);
    await expect(as('admin', "update quote_requests set phone = '0'")).rejects.toThrow(/permission denied/);
    await expect(as('admin', "delete from products where id = 'planche'")).rejects.toThrow(/permission denied/);
    await expect(as('admin', `insert into admin_profiles (user_id) values ('${USER}')`)).rejects.toThrow(/permission denied/);
  });
});

describe('catalogue rules', () => {
  const refuses = (sql: string, why: RegExp) => expect(as('admin', sql), sql).rejects.toThrow(why);
  it('refuses inconsistent products', async () => {
    await refuses("update products set price_type = 'fixed' where id = 'planche'", /published_price/);
    await refuses("update products set stock = 0 where id = 'planche'", /empty_stock/);
    await refuses("update products set price = -1 where id = 'madrier'", /price/);
    await refuses("update products set id = 'autre' where id = 'planche'", /product_id_is_permanent/);
    expect((await as('admin', "update products set stock = 0, availability = 'on_order' where id = 'planche'")).affected).toBe(1);
  });
});

describe('submit_quote', () => {
  const key = (n: number) => `22222222-2222-4222-8222-${String(n).padStart(12, '0')}`;
  const lines = async (ref: string) =>
    (await db.query('select i.product_id, i.quantity, i.price::float, i.name_fr from quote_request_items i join quote_requests q on q.id = i.quote_id where q.reference = $1 order by 1', [ref])).rows;
  const count = async () => (await db.query<{ n: number }>('select count(*)::int n from quote_requests')).rows[0].n;

  it('stores the request with names and prices read from the catalogue', async () => {
    const ref = await submit({ ...quote({ requestKey: key(1) }), items: [{ productId: 'madrier', quantity: 20, price: 0.01, name: 'faux' }] }, 'a');
    expect(ref).toMatch(/^DV-\d{6}-[0-9A-F]{6}$/);
    expect(await lines(ref)).toEqual([{ product_id: 'madrier', quantity: 20, price: 45, name_fr: 'Madrier' }]);
  });

  it('updates the same request when it is sent again', async () => {
    const ref = await submit(quote({ requestKey: key(2) }), 'b');
    const before = await count();
    const again = await submit(quote({ requestKey: key(2), city: 'Kénitra', items: [{ productId: 'planche', quantity: 3 }] }), 'b');
    expect(again).toBe(ref);
    expect(await count()).toBe(before);
    expect((await lines(ref)).map((l) => (l as { product_id: string }).product_id)).toEqual(['planche']);
  });

  it('does not touch a request the depot already works on', async () => {
    const ref = await submit(quote({ requestKey: key(3) }), 'c');
    await db.query("update quote_requests set status = 'in_progress' where reference = $1", [ref]);
    await expect(submit(quote({ requestKey: key(3), city: 'Kénitra' }), 'c')).rejects.toThrow('quote_locked');
  });

  it('stores nothing when a product is unknown or withdrawn', async () => {
    const before = await count();
    for (const id of ['inconnu', 'retire']) await expect(submit(quote({ requestKey: key(4), items: [{ productId: 'madrier', quantity: 1 }, { productId: id, quantity: 1 }] }), 'd')).rejects.toThrow('unknown_product');
    expect(await count()).toBe(before);
  });

  it('accepts a request described in words only', async () => {
    expect(await lines(await submit(quote({ requestKey: key(5), items: [], message: 'Bois pour une étable' }), 'e'))).toEqual([]);
  });

  it('limits one visitor without blocking the others', async () => {
    for (let i = 0; i < 10; i++) await submit(quote({ requestKey: key(100 + i) }), 'spam');
    await expect(submit(quote({ requestKey: key(200) }), 'spam')).rejects.toThrow('rate_limited');
    await submit(quote({ requestKey: key(201) }), 'other');
  });
});
