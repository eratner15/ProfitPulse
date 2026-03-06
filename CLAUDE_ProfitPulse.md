# CLAUDE.md — ProfitPulse: Passive Profitability Intelligence

## Build Spec for Claude Code
### Cafecito AI | March 2026

---

## WHAT YOU ARE BUILDING

You are building **ProfitPulse** — a passive profitability intelligence system for flat-fee and subscription-based law firms. It answers one question Jason Sampson (Venerable Business Law, Tampa FL) has been asking since day one:

> "I don't do hourly work. It's either flat fee per job or subscription based. So I would love to have some sort of automated AI-based tracking mechanism."

ProfitPulse tracks the true cost of delivering legal services to each client **without any manual time entry**. It pulls activity data from the tools attorneys already use, uses AI to attribute that activity to clients and matters, and calculates per-client profitability automatically.

This is NOT a time tracker for billing clients. Jason already knows what he charges. This tells him what it **costs** him to serve each client — the number he's never had.

---

## TECH STACK

```
Runtime:        Cloudflare Workers (Hono.js)
Database:       Cloudflare D1 (SQLite)
Storage:        Cloudflare R2 (activity logs, exports)
AI:             Claude API (claude-sonnet-4-20250514) via @anthropic-ai/sdk
Email:          Resend API (weekly digest reports)
Frontend:       Static HTML/CSS/JS served from Workers
Auth:           Access code per tenant (consistent with existing Venerable platform)
Domain:         cafecito-ai.com/profitpulse (or subpath TBD)
```

---

## SAFETY RULES (NON-NEGOTIABLE)

### NEVER:
- `rm -rf` anything outside your project directory
- Delete or modify existing Cloudflare resources you did not create
- Store API keys, OAuth tokens, or secrets in code — always use `wrangler secret put`
- Store raw email bodies or full document contents — only metadata and summaries
- Retry a failed destructive operation
- Deploy without testing all endpoints

### ALWAYS:
- Verify `wrangler whoami` before any Cloudflare operations — STOP if auth fails
- Log every new Cloudflare resource (D1 ID, R2 bucket, Worker name) to `RESOURCES.md`
- Test each build step before moving to the next
- Handle API failures gracefully — never crash on a bad response from Google, HighLevel, or monday.com
- Respect rate limits on all external APIs
- Encrypt OAuth tokens at rest in D1

---

## PROJECT STRUCTURE

```
profitpulse/
├── CLAUDE.md               # This file
├── RESOURCES.md            # Track all Cloudflare resources created
├── wrangler.toml           # Workers config with D1 + R2 bindings
├── package.json
├── tsconfig.json
├── src/
│   ├── index.ts            # Hono.js router — all routes mounted here
│   ├── routes/
│   │   ├── auth.ts         # Access code validation
│   │   ├── capture.ts      # Manual voice/text capture endpoint
│   │   ├── sync.ts         # External data source sync endpoints
│   │   ├── review.ts       # Daily review and approval endpoints
│   │   ├── analytics.ts    # Profitability dashboard data endpoints
│   │   ├── clients.ts      # Client/matter CRUD
│   │   ├── settings.ts     # Tenant config, cost rates, integrations
│   │   └── reports.ts      # Weekly digest, export endpoints
│   ├── services/
│   │   ├── ai-attributor.ts    # Claude-powered activity attribution
│   │   ├── google-sync.ts      # Google Workspace API integration
│   │   ├── highlevel-sync.ts   # HighLevel CRM sync
│   │   ├── monday-sync.ts      # monday.com sync
│   │   ├── cogs-calculator.ts  # Profitability math engine
│   │   └── digest-mailer.ts    # Weekly email report via Resend
│   ├── lib/
│   │   ├── claude.ts           # Claude API wrapper
│   │   ├── db.ts               # D1 helper functions
│   │   ├── oauth.ts            # OAuth2 token management
│   │   └── duration.ts         # Duration estimation logic
│   └── types.ts                # TypeScript interfaces
├── schema.sql              # Full D1 database schema
├── seed.sql                # Demo data for testing
└── public/
    ├── index.html          # Dashboard — main profitability view
    ├── review.html         # Daily review interface
    ├── capture.html        # Voice/text quick capture page (mobile-first)
    ├── settings.html       # Integration setup, cost rates, client management
    └── assets/
        └── style.css       # Shared styles
```

---

## DATABASE SCHEMA (schema.sql)

Build ALL tables upfront. Do not add tables later. This avoids D1 migration pain.

```sql
-- Tenants (multi-tenant ready from day one)
CREATE TABLE IF NOT EXISTS tenants (
    id TEXT PRIMARY KEY,
    firm_name TEXT NOT NULL,
    access_code TEXT NOT NULL,
    owner_email TEXT,
    timezone TEXT DEFAULT 'America/New_York',
    created_at TEXT DEFAULT (datetime('now')),
    settings TEXT DEFAULT '{}'  -- JSON: notification prefs, digest schedule, etc.
);

-- Attorneys (people whose time we track)
CREATE TABLE IF NOT EXISTS attorneys (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    role TEXT DEFAULT 'associate',  -- partner, associate, of_counsel, paralegal
    hourly_cost_rate REAL NOT NULL, -- Loaded cost: salary + benefits + overhead / annual hours
    is_active INTEGER DEFAULT 1,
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
    billing_type TEXT NOT NULL,        -- 'flat_fee', 'subscription', 'retainer'
    status TEXT DEFAULT 'active',      -- active, inactive, dormant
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
    matter_type TEXT NOT NULL,         -- 'entity_formation', 'operating_agreement', 'contract_review', 'fractional_gc', 'dispute', 'ma_support', 'other'
    fee_amount REAL,                   -- Flat fee amount OR monthly subscription allocation
    fee_type TEXT NOT NULL,            -- 'flat_fee', 'subscription_allocated', 'included'
    status TEXT DEFAULT 'active',      -- active, completed, on_hold
    opened_date TEXT DEFAULT (date('now')),
    closed_date TEXT,
    assigned_attorney_id TEXT,
    notes TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (tenant_id) REFERENCES tenants(id),
    FOREIGN KEY (client_id) REFERENCES clients(id),
    FOREIGN KEY (assigned_attorney_id) REFERENCES attorneys(id)
);

-- Activity log (the core data — every captured activity)
CREATE TABLE IF NOT EXISTS activities (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    source TEXT NOT NULL,              -- 'manual', 'google_email', 'google_calendar', 'google_docs', 'highlevel', 'monday', 'platform'
    source_id TEXT,                    -- External ID from source system (for dedup)
    attorney_id TEXT,                  -- Who performed the activity
    client_id TEXT,                    -- AI-attributed or manually assigned
    matter_id TEXT,                    -- AI-attributed or manually assigned
    activity_type TEXT NOT NULL,       -- 'drafting', 'communication', 'research', 'meeting', 'admin', 'review', 'call', 'other'
    description TEXT NOT NULL,         -- Human-readable summary
    duration_minutes REAL NOT NULL,    -- Estimated or actual duration
    occurred_at TEXT NOT NULL,         -- When the activity happened
    confidence TEXT DEFAULT 'high',    -- 'high', 'medium', 'low' (AI attribution confidence)
    status TEXT DEFAULT 'pending',     -- 'pending', 'approved', 'corrected', 'rejected'
    raw_data TEXT,                     -- JSON: original data from source (email subject, calendar event, etc.)
    ai_reasoning TEXT,                 -- JSON: why AI attributed to this client/matter
    corrected_from TEXT,               -- JSON: original attribution if corrected (for learning)
    reviewed_by TEXT,                  -- Attorney ID who approved/corrected
    reviewed_at TEXT,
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
    date TEXT NOT NULL,                -- YYYY-MM-DD
    attorney_id TEXT,
    total_activities INTEGER DEFAULT 0,
    total_minutes REAL DEFAULT 0,
    approved_count INTEGER DEFAULT 0,
    pending_count INTEGER DEFAULT 0,
    corrected_count INTEGER DEFAULT 0,
    auto_approved_count INTEGER DEFAULT 0,
    status TEXT DEFAULT 'pending',     -- 'pending', 'reviewed', 'approved'
    created_at TEXT DEFAULT (datetime('now')),
    UNIQUE(tenant_id, date, attorney_id),
    FOREIGN KEY (tenant_id) REFERENCES tenants(id),
    FOREIGN KEY (attorney_id) REFERENCES attorneys(id)
);

-- Monthly COGS (pre-computed profitability per client per month)
CREATE TABLE IF NOT EXISTS monthly_cogs (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    month TEXT NOT NULL,               -- YYYY-MM
    client_id TEXT NOT NULL,
    revenue REAL DEFAULT 0,
    attorney_cost REAL DEFAULT 0,
    ai_cost REAL DEFAULT 0,
    total_cost REAL DEFAULT 0,
    margin REAL DEFAULT 0,
    margin_percent REAL DEFAULT 0,
    total_hours REAL DEFAULT 0,
    matter_count INTEGER DEFAULT 0,
    alert_level TEXT DEFAULT 'healthy', -- 'healthy' (>60%), 'watch' (40-60%), 'low_margin' (<40%)
    created_at TEXT DEFAULT (datetime('now')),
    UNIQUE(tenant_id, month, client_id),
    FOREIGN KEY (tenant_id) REFERENCES tenants(id),
    FOREIGN KEY (client_id) REFERENCES clients(id)
);

-- Integration credentials (encrypted OAuth tokens)
CREATE TABLE IF NOT EXISTS integrations (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    provider TEXT NOT NULL,            -- 'google', 'highlevel', 'monday'
    status TEXT DEFAULT 'pending',     -- 'pending', 'connected', 'error', 'revoked'
    access_token_encrypted TEXT,
    refresh_token_encrypted TEXT,
    token_expires_at TEXT,
    scopes TEXT,                       -- JSON array of granted scopes
    last_sync_at TEXT,
    sync_cursor TEXT,                  -- Provider-specific pagination cursor
    error_message TEXT,
    config TEXT DEFAULT '{}',          -- JSON: provider-specific config
    created_at TEXT DEFAULT (datetime('now')),
    UNIQUE(tenant_id, provider),
    FOREIGN KEY (tenant_id) REFERENCES tenants(id)
);

-- Attribution learning (corrections train the AI over time)
CREATE TABLE IF NOT EXISTS attribution_rules (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    rule_type TEXT NOT NULL,           -- 'email_domain', 'email_address', 'subject_keyword', 'calendar_attendee', 'document_name_pattern'
    match_value TEXT NOT NULL,         -- The pattern to match
    client_id TEXT,                    -- Map to this client
    matter_id TEXT,                    -- Map to this matter (optional, more specific)
    confidence_boost REAL DEFAULT 0.2, -- How much to boost confidence when this rule matches
    source TEXT DEFAULT 'learned',     -- 'manual' (user created), 'learned' (from corrections)
    times_applied INTEGER DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (tenant_id) REFERENCES tenants(id),
    FOREIGN KEY (client_id) REFERENCES clients(id)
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
```

---

## CORE LOGIC

### 1. AI Attribution Engine (services/ai-attributor.ts)

This is the brain. Every incoming activity (email sent, calendar event, document edit, CRM action) passes through this service. It uses Claude to determine which client, matter, and activity type each activity belongs to.

```typescript
interface AttributionRequest {
    tenant_id: string;
    activity: {
        source: string;           // 'google_email', 'google_calendar', etc.
        raw_description: string;  // Subject line, event title, document name, etc.
        participants: string[];   // Email recipients, calendar attendees, etc.
        timestamp: string;
        duration_hint?: number;   // If source provides duration (calendar events)
        metadata: Record<string, any>; // Source-specific data
    };
    context: {
        clients: { id: string; name: string; company: string; email: string }[];
        matters: { id: string; client_id: string; title: string; matter_type: string; status: string }[];
        attorneys: { id: string; name: string; email: string }[];
        rules: { match_value: string; client_id: string; matter_id?: string; rule_type: string }[];
    };
}

interface AttributionResult {
    client_id: string | null;
    matter_id: string | null;
    attorney_id: string | null;
    activity_type: string;        // drafting, communication, research, meeting, admin, call
    description: string;          // Clean human-readable description
    duration_minutes: number;     // Estimated duration
    confidence: 'high' | 'medium' | 'low';
    reasoning: string;            // Why this attribution was chosen
}
```

**Claude prompt structure for attribution:**
```
You are an AI assistant that attributes law firm work activities to clients and matters.

FIRM CONTEXT:
- Active clients: [list with names, companies, emails]
- Active matters: [list with titles, types, client associations]
- Attorneys: [list with names, emails]
- Known patterns: [attribution rules from past corrections]

ACTIVITY TO CLASSIFY:
- Source: [google_email / google_calendar / etc.]
- Description: [subject line, event title, etc.]
- Participants: [email addresses, attendee names]
- Timestamp: [when it happened]

INSTRUCTIONS:
1. Match this activity to a client and matter from the lists above.
2. If participants include a client email, that's a strong signal.
3. If the subject/title mentions a client name, company, or matter type, use that.
4. Check known patterns for email domain or keyword matches.
5. Estimate duration based on activity type:
   - Email (sent): 3-5 minutes
   - Email (received + read): 1-2 minutes
   - Calendar meeting: use actual duration from event
   - Document edit: use edit session duration if available, else estimate 15-30 min
   - CRM activity: 2-5 minutes
   - Phone call: use call duration if available
6. Rate your confidence:
   - HIGH: participant email matches a client, or subject clearly references a matter
   - MEDIUM: keyword match or likely inference, but could be wrong
   - LOW: best guess, no strong signal

Return ONLY valid JSON (no markdown, no backticks):
{
    "client_id": "client ID or null",
    "matter_id": "matter ID or null",
    "attorney_id": "attorney ID or null",
    "activity_type": "one of: drafting, communication, research, meeting, admin, review, call, other",
    "description": "clean 1-sentence description",
    "duration_minutes": number,
    "confidence": "high, medium, or low",
    "reasoning": "1-2 sentence explanation"
}
```

**IMPORTANT:** Batch activities when possible. Instead of one Claude call per email, batch 10-20 activities per call to reduce latency and cost.

### 2. Duration Estimation (lib/duration.ts)

Default duration estimates by activity type when source doesn't provide exact timing:

```
Email (composed/sent):       5 minutes
Email (read/received):       2 minutes
Email (with attachment):     8 minutes
Calendar event:              Use actual event duration
Document creation:           30 minutes (first edit session)
Document edit:               15 minutes (subsequent edits)
Phone call (HighLevel):      Use actual call duration
Text message:                2 minutes
CRM update:                  3 minutes
monday.com task update:      5 minutes
Research (web/document):     20 minutes
```

These are conservative starting estimates. The system learns better estimates from attorney corrections over time.

### 3. COGS Calculator (services/cogs-calculator.ts)

Runs monthly (or on-demand) to compute profitability per client.

```typescript
interface COGSReport {
    tenant_id: string;
    month: string;                    // 'YYYY-MM'
    
    // Firm-level summary
    total_revenue: number;
    total_cost: number;
    total_margin: number;
    overall_margin_percent: number;
    
    // Per-client breakdown
    clients: {
        client_id: string;
        client_name: string;
        matters_count: number;
        revenue: number;              // Sum of flat fees + subscription allocation
        attorney_hours: number;
        attorney_cost: number;        // hours * loaded hourly rate
        ai_cost: number;             // platform AI processing (from Venerable GC activity)
        total_cost: number;
        margin: number;
        margin_percent: number;
        alert: 'healthy' | 'watch' | 'low_margin';
        trend: 'improving' | 'stable' | 'declining';  // vs previous month
    }[];
    
    // Per-attorney efficiency
    attorneys: {
        attorney_id: string;
        name: string;
        total_hours: number;
        matters_touched: number;
        avg_hours_per_matter: number;
        cost_generated: number;
    }[];
    
    // Practice area breakdown
    practice_areas: {
        matter_type: string;
        count: number;
        avg_revenue: number;
        avg_cost: number;
        avg_margin_percent: number;
    }[];
}
```

**Alert thresholds:**
- `healthy`: margin >= 60%
- `watch`: margin 40-59%
- `low_margin`: margin < 40%

**Revenue calculation:**
- `flat_fee` matters: use `matters.fee_amount`
- `subscription_allocated`: `client subscription amount / number of active matters for that client in the month`
- `included`: $0 revenue (bundled service, still track cost)

**Cost calculation:**
- `attorney_cost = sum(approved_activity_duration_minutes) / 60 * attorney.hourly_cost_rate`
- `ai_cost = count(AI-processed activities for this client) * $0.05` (approximate per-activity AI cost)

### 4. Google Workspace Sync (services/google-sync.ts)

**OAuth2 flow:**
1. User clicks "Connect Google Workspace" on settings page
2. Redirect to Google OAuth consent screen with scopes:
   - `https://www.googleapis.com/auth/gmail.readonly` (email metadata only)
   - `https://www.googleapis.com/auth/calendar.readonly`
   - `https://www.googleapis.com/auth/drive.metadata.readonly` (doc edit history)
3. Callback stores encrypted tokens in `integrations` table
4. Scheduled sync (every 30 min via Workers Cron Trigger) pulls new activity

**What we pull from Gmail:**
- Sent emails: subject, recipients, timestamp, has_attachment
- NOT the email body (privacy + storage). Subject + recipients is enough for attribution.

**What we pull from Calendar:**
- Events: title, attendees, start/end time, duration
- Only events where the attorney is an attendee or organizer

**What we pull from Drive:**
- Recent document edits: document name, last edit timestamp, edit duration (if available via revision history)
- Only docs edited in the sync window

**Deduplication:** Use `source_id` (e.g., Gmail message ID, Calendar event ID) to prevent duplicate activities on re-sync.

### 5. HighLevel Sync (services/highlevel-sync.ts)

Pull via HighLevel API v2:
- Call logs: caller, callee, duration, timestamp
- Text messages: to/from, timestamp
- Contact activity: notes, pipeline stage changes
- Tag client activities by matching contact email/phone to client records

### 6. monday.com Sync (services/monday-sync.ts)

Pull via monday.com GraphQL API:
- Item updates: board name, item name, column changes, timestamp
- Time tracking column data (if attorneys use it)
- Match board items to matters by name/ID mapping stored in settings

---

## API ENDPOINTS

All endpoints require `X-Access-Code` header matching the tenant's access code.

### Auth
```
POST /api/auth/verify          # Verify access code, return tenant info
```

### Manual Capture
```
POST /api/capture               # Submit voice/text brain dump
    Body: { text: string, attorney_id: string, date?: string }
    Returns: { activities: AttributionResult[] }
    
    AI parses the free-text input into structured activities.
    Example input: "Today I drafted the Rodriguez NDA, had a 30 min call
    with Garcia about entity formation, and spent about an hour on emails
    for the Thompson operating agreement."
    Returns 3 structured activities with client/matter attributions.
```

### Sync
```
POST /api/sync/google           # Trigger manual Google Workspace sync
POST /api/sync/highlevel        # Trigger manual HighLevel sync
POST /api/sync/monday           # Trigger manual monday.com sync
GET  /api/sync/status           # Get last sync time and status for all providers
```

### Review
```
GET  /api/review/daily?date=YYYY-MM-DD&attorney_id=X
    Returns: activities grouped by client/matter, sorted by confidence
    
POST /api/review/approve        # Approve a single activity
    Body: { activity_id: string }
    
POST /api/review/correct        # Correct an activity's attribution
    Body: { activity_id: string, client_id: string, matter_id?: string, 
            activity_type?: string, duration_minutes?: number }
    Side effect: creates/updates attribution_rules based on correction
    
POST /api/review/reject         # Mark activity as non-work or irrelevant
    Body: { activity_id: string }
    
POST /api/review/approve-day    # Approve all pending activities for a day
    Body: { date: string, attorney_id: string }
    Only approves 'high' confidence items. Medium/low stay pending.

POST /api/review/bulk-correct   # Correct multiple activities at once
    Body: { activity_ids: string[], client_id: string, matter_id?: string }
```

### Analytics
```
GET  /api/analytics/dashboard?month=YYYY-MM
    Returns: COGSReport for the month
    
GET  /api/analytics/client/:clientId?months=6
    Returns: Per-client profitability trend over N months
    
GET  /api/analytics/attorney/:attorneyId?months=6
    Returns: Per-attorney efficiency metrics over N months
    
GET  /api/analytics/practice-areas?months=6
    Returns: Profitability by matter type
    
GET  /api/analytics/dormant?months_inactive=6
    Returns: Clients with no activity in N months + lifetime value
    
GET  /api/analytics/pricing-intelligence
    Returns: Recommended fee adjustments based on actual cost data
    (e.g., "Your entity formations average $X cost. At $Y fee, margin is Z%.")
```

### Clients & Matters
```
GET    /api/clients                    # List all clients with summary stats
POST   /api/clients                    # Create client
PUT    /api/clients/:id                # Update client
GET    /api/clients/:id/matters        # List matters for a client

GET    /api/matters                    # List all active matters
POST   /api/matters                    # Create matter
PUT    /api/matters/:id                # Update matter (including close)
```

### Settings
```
GET    /api/settings                   # Get tenant settings
PUT    /api/settings                   # Update tenant settings
GET    /api/settings/integrations      # Get integration statuses
POST   /api/settings/integrations/:provider/connect   # Start OAuth flow
DELETE /api/settings/integrations/:provider            # Disconnect
GET    /api/attorneys                  # List attorneys
POST   /api/attorneys                  # Add attorney
PUT    /api/attorneys/:id              # Update attorney (incl. cost rate)
```

### Reports
```
GET    /api/reports/weekly-digest?week=YYYY-WW
    Returns: Weekly summary data
    
POST   /api/reports/send-digest
    Triggers: Send weekly digest email via Resend to tenant owner
    
GET    /api/reports/export?month=YYYY-MM&format=csv
    Returns: CSV export of all approved activities for the month
```

---

## FRONTEND DESIGN

### Design System

Clean, professional, data-forward. Think Bloomberg Terminal meets legal brief. NOT a SaaS dashboard. NOT material design.

```css
/* Colors */
--ink: #1a1a2e;           /* Primary text, headers */
--slate: #4a4a5a;         /* Secondary text */
--gold: #B8963E;          /* Accents, highlights, healthy indicators */
--cream: #FAF8F4;         /* Backgrounds */
--parchment: #F0EDE6;     /* Cards, panels */
--white: #FFFFFF;
--green: #2E7D32;         /* Healthy margin */
--amber: #F57F17;         /* Watch margin */
--red: #C62828;           /* Low margin */
--border: rgba(26, 26, 46, 0.1);

/* Typography */
--font-heading: 'Inter', system-ui, sans-serif;
--font-body: 'Inter', system-ui, sans-serif;
--font-data: 'JetBrains Mono', monospace;

/* Rules */
- No shadows. Use borders.
- No rounded corners > 4px.
- No gradients.
- Data tables: monospaced numbers, right-aligned currency and percentages.
- Mobile-first. Jason reviews on his phone.
```

### Dashboard (index.html)

Main view. Shows profitability at a glance.

**Top bar:** Month selector | Refresh button | Settings gear

**Summary cards (top row):**
- Total Revenue | Total Cost | Total Margin | Margin %
- Each with trend arrow vs previous month

**Client profitability table (main content):**
| Client | Matters | Revenue | Cost | Margin | Margin % | Alert | Trend |
- Sortable by any column
- Click client name to drill into detail
- Alert column: colored dot (green/amber/red)
- Trend column: arrow up/down/flat

**Practice area breakdown (side panel or below):**
- Bar chart or simple table showing margin % by matter type

**Dormant clients alert (bottom):**
- Yellow banner: "3 clients haven't engaged in 6+ months. Combined lifetime value: $X."
- Click to see list with "reconnect" prompt

### Review Page (review.html)

Daily activity review. Mobile-optimized. Fast.

**Top:** Date selector (defaults to today) | Attorney filter

**Activity list grouped by client:**
```
Rodriguez Family Office          4 activities | ~2.1 hours
  [GREEN]  Email: NDA revision follow-up              5 min    [Approve]
  [GREEN]  Calendar: Entity formation call            30 min    [Approve]
  [YELLOW] Document: Operating agreement draft        45 min    [Approve] [Reassign]
  [RED]    Email: Lunch reservation                    2 min    [Reject]  [Assign]

Thompson Industries              2 activities | ~1.5 hours
  ...

Unattributed                     1 activity
  [RED]    Email: "RE: partnership question"          5 min     [Assign to client]
```

**Actions per activity:**
- Tap to approve (turns green, moves to approved)
- "Reassign" to pick different client/matter
- "Reject" to mark as non-work
- Swipe gestures on mobile: right = approve, left = reject

**Bottom bar:** "Approve All High Confidence" button (approves all green items at once)

### Capture Page (capture.html)

Mobile-first. Big text area. Fast submission.

**Layout:**
- Large text input (auto-expanding textarea)
- Attorney selector (if multiple)
- "Process" button
- Below: AI-parsed activities appear for review before saving

**Placeholder text:** "What did you work on today? (e.g., 'Spent 2 hours on the Rodriguez NDA, 30 min call with Garcia about entity formation, and handled Thompson emails')"

### Settings Page (settings.html)

**Sections:**
1. **Integrations** — Connect/disconnect Google, HighLevel, monday.com with status indicators
2. **Attorneys** — Add/edit attorneys with name, email, role, hourly cost rate
3. **Clients & Matters** — Manage client list and matters
4. **Attribution Rules** — View and edit learned patterns (e.g., "emails from @rodriguez.com → Rodriguez Family Office")
5. **Notifications** — Weekly digest preferences

---

## BUILD SEQUENCE

Execute in this order. Each step produces working, testable functionality.

### Step 1: Infrastructure
- Initialize project with wrangler, Hono.js, TypeScript
- Create D1 database, run schema.sql
- Create R2 bucket
- Set up wrangler.toml with bindings
- Deploy skeleton Worker with health check endpoint
- **Test:** `curl /api/health` returns 200

### Step 2: Auth + Client/Matter CRUD
- Implement access code auth middleware
- Build client and matter CRUD endpoints
- Build attorney CRUD endpoints
- Create seed.sql with Venerable demo data (Jason + 2 associates, 8-10 clients, 15-20 matters)
- **Test:** Create, read, update clients and matters via curl

### Step 3: Manual Capture + AI Attribution
- Build the capture endpoint
- Implement AI attributor service with Claude
- Build capture.html (mobile-first)
- **Test:** Submit "Worked on Rodriguez NDA for 2 hours, called Garcia about entity formation" → get back 2 structured, attributed activities

### Step 4: Review Interface
- Build review endpoints (approve, correct, reject, bulk)
- Build review.html with daily activity list
- Implement correction → attribution rule learning
- **Test:** Capture activities, review them, correct one, verify rule is created

### Step 5: COGS Calculator + Dashboard
- Build COGS calculator service
- Build analytics endpoints
- Build index.html dashboard with profitability table and summary cards
- **Test:** With approved activities and matter fees, see per-client margin calculations

### Step 6: Google Workspace Integration
- Implement OAuth2 flow for Google
- Build Gmail sync (email metadata only)
- Build Calendar sync
- Build Drive sync (document edit metadata)
- Add Cron Trigger for scheduled sync (every 30 minutes)
- **Test:** Connect Google account, trigger sync, see activities appear in review

### Step 7: HighLevel Integration
- Implement HighLevel API connection
- Pull call logs, text messages, contact activity
- **Test:** Connect HighLevel, sync, see CRM activities in review

### Step 8: monday.com Integration
- Implement monday.com GraphQL connection
- Pull task updates and time tracking data
- **Test:** Connect monday.com, sync, see project activities in review

### Step 9: Weekly Digest + Reports
- Build digest email template
- Implement Resend integration for weekly report
- Build CSV export endpoint
- Add Cron Trigger for weekly digest (Monday 8am)
- **Test:** Trigger digest, receive formatted email with weekly profitability summary

### Step 10: Intelligence Layer
- Dormant client detection
- Pricing intelligence (compare actual costs to flat fees)
- Matter cost comparison (this matter vs average for type)
- Attorney efficiency benchmarking
- **Test:** Dashboard shows dormant client alerts and pricing recommendations

---

## SEED DATA (seed.sql)

Create realistic demo data for Venerable Business Law:

**Tenant:** Venerable Business Law (venerable-001)

**Attorneys:**
- Jason Sampson (partner, $175/hr loaded cost)
- Associate 1 (associate, $85/hr loaded cost)
- Associate 2 (associate, $75/hr loaded cost)

**Clients (8-10):**
- Rodriguez Family Office (subscription, $2,500/mo)
- Thompson Industries (flat fee, multiple matters)
- Garcia Dental Group (subscription, $1,500/mo)
- Miami Beach Holdings LLC (flat fee)
- Coastal Construction Co (flat fee)
- Bright Horizons Daycare (subscription, $1,000/mo)
- Sterling Ventures (flat fee)
- Parkview Medical Associates (subscription, $2,000/mo)

**Matters (15-20):** Mix of entity formation, operating agreements, contract reviews, fractional GC, and M&A support across the clients above.

**Sample activities (50+):** Pre-populate with 2-3 weeks of realistic approved activities so the dashboard has data on first load. Include a mix of email, calendar, document, and call activities.

---

## CRON TRIGGERS (wrangler.toml)

```toml
[triggers]
crons = [
    "*/30 * * * *",    # Every 30 min: sync external data sources
    "0 12 * * 1"       # Monday 8am ET (noon UTC): send weekly digest
]
```

In the Worker's `scheduled` handler:
- 30-min cron: run google-sync, highlevel-sync, monday-sync for all active tenants
- Weekly cron: calculate COGS for previous week, send digest emails

---

## ENVIRONMENT SECRETS

Set via `wrangler secret put`:
```
ANTHROPIC_API_KEY       # Claude API key
RESEND_API_KEY          # Resend email API key
GOOGLE_CLIENT_ID        # Google OAuth client ID
GOOGLE_CLIENT_SECRET    # Google OAuth client secret
HIGHLEVEL_API_KEY       # HighLevel API key (or per-tenant via settings)
MONDAY_API_KEY          # monday.com API key (or per-tenant via settings)
ENCRYPTION_KEY          # For encrypting OAuth tokens at rest
```

---

## wrangler.toml

```toml
name = "profitpulse"
main = "src/index.ts"
compatibility_date = "2024-12-01"

[[d1_databases]]
binding = "DB"
database_name = "profitpulse-db"
database_id = ""  # Set after creation

[[r2_buckets]]
binding = "STORAGE"
bucket_name = "profitpulse-storage"

[triggers]
crons = ["*/30 * * * *", "0 12 * * 1"]

[vars]
ENVIRONMENT = "production"

# Secrets (set via wrangler secret put):
# ANTHROPIC_API_KEY
# RESEND_API_KEY
# GOOGLE_CLIENT_ID
# GOOGLE_CLIENT_SECRET
# ENCRYPTION_KEY
```

---

## SUCCESS CRITERIA

**Phase 1 (Steps 1-5) is successful when:**
- Jason can do a 60-second voice/text brain dump and see structured, attributed activities
- The review interface takes < 3 minutes to approve a full day
- The dashboard shows per-client profitability with accurate margin calculations
- Zero activities are lost between capture and review
- The system works on Jason's phone

**Phase 2 (Steps 6-8) is successful when:**
- Google Workspace syncs automatically every 30 minutes
- Attorney daily brain dump shrinks to just reviewing/correcting what the system already captured
- HighLevel calls and texts appear as attributed activities
- monday.com task activity is captured and attributed

**Phase 3 (Steps 9-10) is successful when:**
- Jason receives a weekly profitability digest email every Monday
- The dashboard flags dormant clients with reactivation suggestions
- Pricing intelligence shows which flat fees are too low based on actual cost data
- CSV export works for Jason's accountant

---

## NOTES FOR THE BUILDER

1. **Mobile first.** Jason reviews on his phone. Every page must be usable at 375px width. Big touch targets. No hover states.

2. **Speed > polish.** Get the capture → attribute → review → calculate loop working first. Visual refinement comes later.

3. **AI attribution will be wrong sometimes.** That's fine. The review step catches errors. The correction → learning loop makes it better over time. Don't aim for perfection on day one.

4. **Batch Claude API calls.** Attributing 20 activities one-by-one is slow and expensive. Send them in batches of 10-20 with the full client/matter context.

5. **Google OAuth is the hardest integration.** Get it working early (Step 6). HighLevel and monday.com are simpler API key integrations.

6. **The seed data makes the demo.** A dashboard with fake "Client A" is forgettable. A dashboard with "Rodriguez Family Office" showing $2,500 revenue, $1,100 cost, 56% margin (amber alert) is compelling. Make the seed data tell a story.

7. **Attribution rules are the moat.** Every correction Jason makes trains the system. After a month, it should auto-attribute 80%+ of activities with high confidence. This compounding accuracy is what makes the product sticky.

8. **This becomes a product.** If it works for Jason, every flat-fee firm in America needs it. Build clean, multi-tenant-ready code from day one.
