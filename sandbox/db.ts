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
  `CREATE INDEX idx_agent_usage_created ON agent_usage (created_at)`,

  `CREATE TABLE internal_keys (
    name TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,

  `ALTER TABLE sites ADD COLUMN seo TEXT NOT NULL DEFAULT '{}'`,
  `ALTER TABLE sites ADD COLUMN agent TEXT NOT NULL DEFAULT '{}'`,

  `ALTER TABLE admins ADD COLUMN auth_method TEXT NOT NULL DEFAULT 'password'`,
  `UPDATE admins SET auth_method = 'google' WHERE pass_hash IS NULL`,

  `CREATE TABLE connections (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'custom',
    url TEXT NOT NULL,
    api_key_enc TEXT NOT NULL DEFAULT '',
    enabled INTEGER NOT NULL DEFAULT 1,
    last_status TEXT NOT NULL DEFAULT '',
    last_latency_ms INTEGER NOT NULL DEFAULT 0,
    last_detail TEXT NOT NULL DEFAULT '',
    last_checked_at INTEGER,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,

  `CREATE TABLE contact_requests (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    whatsapp TEXT NOT NULL DEFAULT '',
    service TEXT NOT NULL DEFAULT '',
    message TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'new',
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX idx_contact_requests_created ON contact_requests (created_at)`,

  `CREATE TABLE agent_summaries (
    id TEXT PRIMARY KEY,
    site_id TEXT NOT NULL DEFAULT '',
    summary TEXT NOT NULL,
    message_count INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  )`,
];

export function openDb(databases: Deps["databases"]) {
  return databases.open("factory", MIGRATIONS);
}

export type Db = ReturnType<typeof openDb>;
