-- Tenants (multi-tenant ready from day one)
CREATE TABLE IF NOT EXISTS tenants (
    id TEXT PRIMARY KEY,
    firm_name TEXT NOT NULL,
    access_code TEXT NOT NULL,
    owner_email TEXT,
    timezone TEXT DEFAULT 'America/New_York',
    created_at TEXT DEFAULT (datetime('now')),
    settings TEXT DEFAULT '{}'
);

-- Attorneys (people whose time we track)
CREATE TABLE IF NOT EXISTS attorneys (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    role TEXT DEFAULT 'associate',
    hourly_cost_rate REAL NOT NULL,
    is_active INTEGER DEFAULT 1,
    default_practice_area TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (tenant_id) REFERENCES tenants(id)
);

-- Clients
CREATE TABLE IF NOT EXISTS clients (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    name TEXT NOT NULL,
    company TEXT,
    email TEXT,
    billing_type TEXT NOT NULL,
    status TEXT DEFAULT 'active',
    first_matter_date TEXT,
    last_activity_date TEXT,
    lifetime_revenue REAL DEFAULT 0,
    notes TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (tenant_id) REFERENCES tenants(id)
);

-- Matters (individual engagements)
CREATE TABLE IF NOT EXISTS matters (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    client_id TEXT NOT NULL,
    title TEXT NOT NULL,
    matter_type TEXT NOT NULL,
    fee_amount REAL,
    fee_type TEXT NOT NULL,
    status TEXT DEFAULT 'active',
    opened_date TEXT DEFAULT (date('now')),
    closed_date TEXT,
    assigned_attorney_id TEXT,
    notes TEXT,
    matter_code TEXT,
    budgeted_hours REAL,
    practice_area TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (tenant_id) REFERENCES tenants(id),
    FOREIGN KEY (client_id) REFERENCES clients(id),
    FOREIGN KEY (assigned_attorney_id) REFERENCES attorneys(id)
);

-- Activity log (the core data)
CREATE TABLE IF NOT EXISTS activities (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    source TEXT NOT NULL,
    source_id TEXT,
    attorney_id TEXT,
    client_id TEXT,
    matter_id TEXT,
    activity_type TEXT NOT NULL,
    description TEXT NOT NULL,
    duration_minutes REAL NOT NULL,
    occurred_at TEXT NOT NULL,
    confidence TEXT DEFAULT 'high',
    status TEXT DEFAULT 'pending',
    raw_data TEXT,
    ai_reasoning TEXT,
    corrected_from TEXT,
    reviewed_by TEXT,
    reviewed_at TEXT,
    ai_cost REAL DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (tenant_id) REFERENCES tenants(id),
    FOREIGN KEY (attorney_id) REFERENCES attorneys(id),
    FOREIGN KEY (client_id) REFERENCES clients(id),
    FOREIGN KEY (matter_id) REFERENCES matters(id)
);

-- Daily summaries (pre-computed for dashboard performance)
CREATE TABLE IF NOT EXISTS daily_summaries (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    date TEXT NOT NULL,
    attorney_id TEXT,
    total_activities INTEGER DEFAULT 0,
    total_minutes REAL DEFAULT 0,
    approved_count INTEGER DEFAULT 0,
    pending_count INTEGER DEFAULT 0,
    corrected_count INTEGER DEFAULT 0,
    auto_approved_count INTEGER DEFAULT 0,
    status TEXT DEFAULT 'pending',
    created_at TEXT DEFAULT (datetime('now')),
    UNIQUE(tenant_id, date, attorney_id),
    FOREIGN KEY (tenant_id) REFERENCES tenants(id),
    FOREIGN KEY (attorney_id) REFERENCES attorneys(id)
);

-- Monthly COGS (pre-computed profitability per client per month)
CREATE TABLE IF NOT EXISTS monthly_cogs (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    month TEXT NOT NULL,
    client_id TEXT NOT NULL,
    revenue REAL DEFAULT 0,
    attorney_cost REAL DEFAULT 0,
    ai_cost REAL DEFAULT 0,
    total_cost REAL DEFAULT 0,
    margin REAL DEFAULT 0,
    margin_percent REAL DEFAULT 0,
    total_hours REAL DEFAULT 0,
    matter_count INTEGER DEFAULT 0,
    alert_level TEXT DEFAULT 'healthy',
    created_at TEXT DEFAULT (datetime('now')),
    UNIQUE(tenant_id, month, client_id),
    FOREIGN KEY (tenant_id) REFERENCES tenants(id),
    FOREIGN KEY (client_id) REFERENCES clients(id)
);

-- Integration credentials (encrypted OAuth tokens)
CREATE TABLE IF NOT EXISTS integrations (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    provider TEXT NOT NULL,
    status TEXT DEFAULT 'pending',
    access_token_encrypted TEXT,
    refresh_token_encrypted TEXT,
    token_expires_at TEXT,
    scopes TEXT,
    last_sync_at TEXT,
    sync_cursor TEXT,
    error_message TEXT,
    config TEXT DEFAULT '{}',
    created_at TEXT DEFAULT (datetime('now')),
    UNIQUE(tenant_id, provider),
    FOREIGN KEY (tenant_id) REFERENCES tenants(id)
);



-- Tenant secrets (encrypted API keys / client secrets)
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

-- Attribution learning (corrections train the AI over time)
CREATE TABLE IF NOT EXISTS attribution_rules (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    rule_type TEXT NOT NULL,
    match_value TEXT NOT NULL,
    client_id TEXT,
    matter_id TEXT,
    confidence_boost REAL DEFAULT 0.2,
    source TEXT DEFAULT 'learned',
    times_applied INTEGER DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (tenant_id) REFERENCES tenants(id),
    FOREIGN KEY (client_id) REFERENCES clients(id)
);

-- Review corrections tracking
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

-- Fee schedules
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

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_activities_tenant_date ON activities(tenant_id, occurred_at);
CREATE INDEX IF NOT EXISTS idx_activities_tenant_status ON activities(tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_activities_tenant_client ON activities(tenant_id, client_id);
CREATE INDEX IF NOT EXISTS idx_activities_source_id ON activities(source, source_id);
CREATE INDEX IF NOT EXISTS idx_matters_tenant_client ON matters(tenant_id, client_id);
CREATE INDEX IF NOT EXISTS idx_matters_tenant_status ON matters(tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_monthly_cogs_tenant_month ON monthly_cogs(tenant_id, month);
CREATE INDEX IF NOT EXISTS idx_daily_summaries_tenant_date ON daily_summaries(tenant_id, date);
CREATE INDEX IF NOT EXISTS idx_attribution_rules_tenant ON attribution_rules(tenant_id, rule_type);
CREATE INDEX IF NOT EXISTS idx_clients_tenant_status ON clients(tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_tenant_secrets_tenant_key ON tenant_secrets(tenant_id, key_name);
CREATE INDEX IF NOT EXISTS idx_review_corrections_activity ON review_corrections(activity_id);
CREATE INDEX IF NOT EXISTS idx_review_corrections_tenant ON review_corrections(tenant_id);
