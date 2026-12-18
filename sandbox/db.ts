import type { Deps } from "../deps/index.ts";

// Every schema change appends one SQL statement. Never edit a migration that
// already ran in production.
export const MIGRATIONS: string[] = [
  `CREATE TABLE admins (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    name TEXT NOT NULL DEFAULT '',
    role TEXT NOT NULL DEFAULT 'admin',
    pass_hash TEXT,
    pass_salt TEXT,
    pass_iterations INTEGER NOT NULL DEFAULT 60000,
    google_sub TEXT UNIQUE,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,

  `CREATE TABLE sessions (
    token_hash TEXT PRIMARY KEY,
    admin_id TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX idx_sessions_expires ON sessions (expires_at)`,

  `CREATE TABLE login_attempts (
    key TEXT PRIMARY KEY,
    failures INTEGER NOT NULL DEFAULT 0,
    first_at INTEGER NOT NULL,
    locked_until INTEGER NOT NULL DEFAULT 0
  )`,

  `CREATE TABLE settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  )`,

  `CREATE TABLE oauth_states (
    state_hash TEXT PRIMARY KEY,
    purpose TEXT NOT NULL DEFAULT 'admin',
    site_id TEXT NOT NULL DEFAULT '',
    expires_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  )`,

  `CREATE TABLE sites (
    id TEXT PRIMARY KEY,
    slug TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    template TEXT NOT NULL DEFAULT 'consultoria',
    status TEXT NOT NULL DEFAULT 'draft',
    is_primary INTEGER NOT NULL DEFAULT 0,
    theme TEXT NOT NULL,
    content TEXT NOT NULL,
    briefing TEXT NOT NULL DEFAULT '',
    store_enabled INTEGER NOT NULL DEFAULT 0,
    store_mode TEXT NOT NULL DEFAULT 'simple',
    customer_mode TEXT NOT NULL DEFAULT 'guest',
    customer_google_enabled INTEGER NOT NULL DEFAULT 1,
    store_currency TEXT NOT NULL DEFAULT 'BRL',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    published_at INTEGER
  )`,

  `CREATE TABLE views (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    site_id TEXT NOT NULL,
    path TEXT NOT NULL,
    day TEXT NOT NULL,
    country TEXT NOT NULL DEFAULT '',
    device TEXT NOT NULL DEFAULT '',
    referrer TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX idx_views_site_day ON views (site_id, day)`,
  `CREATE INDEX idx_views_day ON views (day)`,

  `CREATE TABLE agent_usage (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    site_id TEXT,
    provider TEXT NOT NULL DEFAULT '',
    model TEXT NOT NULL DEFAULT '',
    prompt_tokens INTEGER NOT NULL DEFAULT 0,
    completion_tokens INTEGER NOT NULL DEFAULT 0,
    total_tokens INTEGER NOT NULL DEFAULT 0,
    ok INTEGER NOT NULL DEFAULT 1,
    error TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
  )`,

  // --- Store and payments -------------------------------------------------
  `CREATE TABLE site_payments (
    site_id TEXT PRIMARY KEY,
    provider TEXT NOT NULL DEFAULT '',
    enabled INTEGER NOT NULL DEFAULT 0,
    mode TEXT NOT NULL DEFAULT 'sandbox',
    credentials_enc TEXT NOT NULL DEFAULT '',
    settings_json TEXT NOT NULL DEFAULT '{}',
    updated_at INTEGER NOT NULL
  )`,

  `CREATE TABLE products (
    id TEXT PRIMARY KEY,
    site_id TEXT NOT NULL,
    name TEXT NOT NULL,
    slug TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    price_cents INTEGER NOT NULL,
    currency TEXT NOT NULL DEFAULT 'BRL',
    stock INTEGER,
    active INTEGER NOT NULL DEFAULT 1,
    image_url TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    UNIQUE (site_id, slug)
  )`,
  `CREATE INDEX idx_products_site ON products (site_id, active)`,

  `CREATE TABLE coupons (
    id TEXT PRIMARY KEY,
    site_id TEXT NOT NULL,
    code TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'percent',
    value INTEGER NOT NULL,
    min_subtotal_cents INTEGER NOT NULL DEFAULT 0,
    max_uses INTEGER,
    used_count INTEGER NOT NULL DEFAULT 0,
    expires_at INTEGER,
    active INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    UNIQUE (site_id, code)
  )`,

  `CREATE TABLE shipping_options (
    id TEXT PRIMARY KEY,
    site_id TEXT NOT NULL,
    name TEXT NOT NULL,
    price_cents INTEGER NOT NULL DEFAULT 0,
    notes TEXT NOT NULL DEFAULT '',
    active INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,

  `CREATE TABLE customers (
    id TEXT PRIMARY KEY,
    site_id TEXT NOT NULL,
    email TEXT NOT NULL,
    name TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL DEFAULT '',
    pass_hash TEXT,
    pass_salt TEXT,
    pass_iterations INTEGER NOT NULL DEFAULT 60000,
    google_sub TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    UNIQUE (site_id, email),
    UNIQUE (site_id, google_sub)
  )`,

  `CREATE TABLE customer_sessions (
    token_hash TEXT PRIMARY KEY,
    customer_id TEXT NOT NULL,
    site_id TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX idx_customer_sessions_expires ON customer_sessions (expires_at)`,

  `CREATE TABLE orders (
    id TEXT PRIMARY KEY,
    site_id TEXT NOT NULL,
    customer_id TEXT NOT NULL DEFAULT '',
    public_token TEXT NOT NULL UNIQUE,
    customer_name TEXT NOT NULL,
    customer_email TEXT NOT NULL,
    customer_phone TEXT NOT NULL DEFAULT '',
    customer_document TEXT NOT NULL DEFAULT '',
    shipping_address_json TEXT NOT NULL DEFAULT '{}',
    subtotal_cents INTEGER NOT NULL,
    discount_cents INTEGER NOT NULL DEFAULT 0,
    shipping_cents INTEGER NOT NULL DEFAULT 0,
    total_cents INTEGER NOT NULL,
    currency TEXT NOT NULL DEFAULT 'BRL',
    coupon_code TEXT NOT NULL DEFAULT '',
    shipping_option_id TEXT NOT NULL DEFAULT '',
    shipping_name TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending',
    payment_provider TEXT NOT NULL DEFAULT '',
    payment_method TEXT NOT NULL DEFAULT '',
    payment_external_id TEXT NOT NULL DEFAULT '',
    payment_data_json TEXT NOT NULL DEFAULT '{}',
    stock_released INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    paid_at INTEGER
  )`,
  `CREATE INDEX idx_orders_site_created ON orders (site_id, created_at)`,
  `CREATE INDEX idx_orders_provider_external ON orders (payment_provider, payment_external_id)`,

  `CREATE TABLE order_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id TEXT NOT NULL,
    product_id TEXT NOT NULL,
    name TEXT NOT NULL,
    unit_price_cents INTEGER NOT NULL,
    quantity INTEGER NOT NULL,
    total_cents INTEGER NOT NULL
  )`,
  `CREATE INDEX idx_order_items_order ON order_items (order_id)`,

  `CREATE TABLE payment_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    provider TEXT NOT NULL,
    event_id TEXT NOT NULL,
    order_id TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT '',
    payload_json TEXT NOT NULL DEFAULT '{}',
    received_at INTEGER NOT NULL,
    UNIQUE (provider, event_id)
  )`,

  `CREATE TABLE provider_downloads (
    provider TEXT PRIMARY KEY,
    installed INTEGER NOT NULL DEFAULT 0,
    version TEXT NOT NULL DEFAULT '',
    installed_at INTEGER NOT NULL DEFAULT 0
  )`,
];

export function openDb(databases: Deps["databases"]) {
  return databases.open("factory", MIGRATIONS);
}

export type Db = ReturnType<typeof openDb>;
