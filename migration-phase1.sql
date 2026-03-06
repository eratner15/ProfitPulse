-- ProfitPulse Phase 1 Migration: Schema additions
-- Run via: npx wrangler d1 execute profitpulse-db --remote --file=migration-phase1.sql

-- 1a. Matters table additions
ALTER TABLE matters ADD COLUMN matter_code TEXT;
ALTER TABLE matters ADD COLUMN budgeted_hours REAL;
ALTER TABLE matters ADD COLUMN practice_area TEXT;

-- 1b. Activities table — ai_cost column
ALTER TABLE activities ADD COLUMN ai_cost REAL DEFAULT 0;

-- 1c. Attorneys table — default practice area
ALTER TABLE attorneys ADD COLUMN default_practice_area TEXT;

-- 1d. New table: review_corrections
CREATE TABLE IF NOT EXISTS review_corrections (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  activity_id TEXT NOT NULL,
  original_client_id TEXT,
  original_matter_id TEXT,
  corrected_client_id TEXT,
  corrected_matter_id TEXT,
  corrected_by TEXT,
  corrected_at TEXT DEFAULT (datetime('now')),
  correction_reason TEXT,
  FOREIGN KEY (tenant_id) REFERENCES tenants(id),
  FOREIGN KEY (activity_id) REFERENCES activities(id)
);

-- 1e. New table: fee_schedules
CREATE TABLE IF NOT EXISTS fee_schedules (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  matter_type TEXT NOT NULL,
  default_fee_amount REAL,
  fee_type TEXT DEFAULT 'flat_fee',
  notes TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  UNIQUE(tenant_id, matter_type),
  FOREIGN KEY (tenant_id) REFERENCES tenants(id)
);

-- Backfill ai_cost on existing activities
UPDATE activities SET ai_cost = 0.05 WHERE ai_cost = 0 OR ai_cost IS NULL;

-- Index for review_corrections
CREATE INDEX IF NOT EXISTS idx_review_corrections_activity ON review_corrections(activity_id);
CREATE INDEX IF NOT EXISTS idx_review_corrections_tenant ON review_corrections(tenant_id);
