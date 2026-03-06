-- ProfitPulse Phase 2 Migration: tenant secrets storage for Setup page and per-tenant API keys
-- Run via: npx wrangler d1 execute profitpulse-db --remote --file=migration-phase2-tenant-secrets.sql

CREATE TABLE IF NOT EXISTS tenant_secrets (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  key_name TEXT NOT NULL,
  encrypted_value TEXT NOT NULL,
  updated_at TEXT DEFAULT (datetime('now')),
  created_at TEXT DEFAULT (datetime('now')),
  UNIQUE(tenant_id, key_name),
  FOREIGN KEY (tenant_id) REFERENCES tenants(id)
);

CREATE INDEX IF NOT EXISTS idx_tenant_secrets_tenant_key ON tenant_secrets(tenant_id, key_name);
