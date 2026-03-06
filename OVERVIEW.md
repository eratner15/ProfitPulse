# ProfitPulse — Product Overview & QA Checklist
### Venerable Business Law | Cafecito AI | March 2026

---

## The Problem

> "I don't do hourly work. It's either flat fee per job or subscription based. So I would love to have some sort of automated AI-based tracking mechanism." — Jason Sampson

You know what you charge. ProfitPulse tells you what it **costs**. No timesheets. No behavior change. Your team keeps working exactly how they work now.

**Live URL:** https://profitpulse.cafecito-ai.com
**Access Code:** `VBL-2026-PULSE`

---

## How It Works

```
CAPTURE  →  ATTRIBUTE  →  REVIEW  →  CALCULATE  →  INSIGHT
```

1. **Capture** — Activities flow in from your existing tools (Gmail, Calendar, HighLevel, monday.com) or via a 60-second voice/text brain dump. You can also upload documents and screenshots.
2. **Attribute** — AI reads each activity and matches it to the right client and matter. It estimates duration automatically.
3. **Review** — Daily review takes < 3 minutes. Approve, correct, or reject. Every correction trains the AI.
4. **Calculate** — System computes attorney cost (hours x loaded rate), adds AI processing cost, and compares to revenue.
5. **Insight** — Dashboard shows per-client margins, alerts, trends, dormant clients, and pricing recommendations.

---

## What You See

### Dashboard (`/`)
| Feature | Description | Spec Reference |
|---------|-------------|----------------|
| Summary Cards | Revenue, Cost, Margin, Margin % for the month with trend arrows | Per-Client Profitability |
| Client Table | Every active client: revenue, cost, margin, margin %, alert dot, trend arrow. Sortable. | Per-Client Profitability |
| Alert System | Green (60%+), Amber (40-59%), Red (<40%) margin indicators | Alert Thresholds |
| Dormant Alerts | Banner showing inactive clients (6+ months) with lifetime value | Dormant Client Alerts |

### Quick Capture (`/capture`)
| Feature | Description | Spec Reference |
|---------|-------------|----------------|
| Brain Dump | Free-text input — AI parses into structured, attributed activities | Layer 2: AI Attribution |
| File Upload | Upload images, PDFs, CSVs, timesheets — AI extracts activity data | Data Collection |
| Attorney Selector | Pick which attorney performed the work | Attorney tracking |
| Date Picker | Backdate entries if capturing yesterday's work | Flexibility |
| Parsed Results | Shows each parsed activity with confidence, duration, and reasoning | AI Attribution Engine |

### Daily Review (`/review`)
| Feature | Description | Spec Reference |
|---------|-------------|----------------|
| Grouped by Client | Activities organized under client headers with hour totals | Layer 3: Daily Review |
| Confidence Dots | Green (auto-approve), Amber (review), Red (flagged) | Confidence Score |
| Approve | One tap, activity counts toward cost | Daily Review |
| Reassign | Wrong client? Pick correct one. System learns from correction. | AI learns over time |
| Reject | Mark as non-work (personal email, lunch, etc.) | Daily Review |
| Approve All High | Bulk approve all green items at once | One tap to approve the day |

### Settings (`/settings`)
| Feature | Description | Spec Reference |
|---------|-------------|----------------|
| Google Workspace | Connect Gmail, Calendar, Drive via OAuth | Data Collection |
| HighLevel CRM | Connect call logs, texts, CRM activity | Data Collection |
| monday.com | Connect task boards and updates | Data Collection |
| Attorneys | Add/edit with name, email, role, loaded hourly cost rate | Attorney Cost Rates |
| Attribution Rules | View/delete learned patterns from corrections | AI learns over time |
| Send Digest | Trigger weekly profitability email | Monthly Reports |
| Export CSV | Download approved activities for any month | Reporting |

---

## Data Sources

### Automatic (Phase 2)
| Source | What We Pull | What We DON'T Pull |
|--------|-------------|-------------------|
| Gmail | Subject lines, recipients, timestamps | Email bodies |
| Google Calendar | Event title, attendees, start/end time | Meeting notes |
| Google Drive | Document name, edit timestamps | Document content |
| HighLevel | Call logs, text messages, pipeline activity | Contact PII beyond name/email |
| monday.com | Task updates, board activity | Board content beyond titles |

### Manual (Phase 1)
| Source | How It Works |
|--------|-------------|
| Brain Dump | Type/dictate what you worked on → AI parses and attributes |
| File Upload | Upload invoices, timesheets, screenshots → AI extracts activities |

---

## The Math

```
Attorney Cost  = Hours on matter  x  Loaded hourly rate
AI Cost        = Activities processed  x  $0.05
Total Cost     = Attorney Cost + AI Cost
Revenue        = Flat fee (or subscription allocation)
Margin         = Revenue - Total Cost
Margin %       = (Margin / Revenue) x 100
```

**Loaded Cost Rates (demo):**
- Jason Sampson (Partner): $175/hr
- Maria Chen (Associate): $85/hr
- David Park (Associate): $75/hr

**Alert Thresholds:**
- **Healthy** (green): 60%+ margin
- **Watch** (amber): 40-59% margin
- **Low Margin** (red): under 40% margin

---

## Intelligence Layer (Phase 3)

| Feature | What It Does | API Endpoint |
|---------|-------------|-------------|
| Pricing Intelligence | Compares flat fees to actual costs by matter type. Recommends fee adjustments. | `GET /api/reports/pricing-intelligence` |
| Attorney Efficiency | Hours, matters touched, cost per attorney. Identifies overload and capacity. | `GET /api/intelligence/attorney-efficiency` |
| Dormant Detection | Flags clients with no activity in 6+ months with lifetime value. | `GET /api/analytics/dormant` |
| Practice Area Analysis | Margin % by matter type (entity formation, contract review, etc.) | `GET /api/analytics/practice-areas` |
| Batch Attribution | AI attributes unmatched sync activities in bulk. | `POST /api/intelligence/attribute-pending` |
| Weekly Digest | Monday morning email: margins, alerts, pending review count. | `POST /api/reports/send-digest` |
| CSV Export | Download all approved activities for any month. | `GET /api/reports/export?month=YYYY-MM` |

---

## Demo Data

The system is pre-loaded with realistic Venerable data for February 2026:

| Client | Billing | Revenue/mo | Matters | Story |
|--------|---------|-----------|---------|-------|
| Rodriguez Family Office | Subscription $2,500/mo | $7,500 | 3 | Heavy user — watch cost |
| Thompson Industries | Flat fee | $6,500 | 2 | Moderate, good margins |
| Garcia Dental Group | Subscription $1,500/mo | $3,000 | 2 | Efficient — low touch |
| Miami Beach Holdings | Flat fee | $12,000 | 2 | Big project, on track |
| Coastal Construction | Flat fee | $5,500 | 2 | Dispute eating hours |
| Bright Horizons Daycare | Subscription $1,000/mo | $2,000 | 2 | Minimal effort, great margin |
| Sterling Ventures | Flat fee (completed) | $8,500 | 2 | DORMANT since Aug 2025 |
| Parkview Medical | Subscription $2,000/mo | $6,000 | 3 | Moderate, steady |

**3 attorneys, 8 clients, 19 matters, 45 activities**

---

## Build Status & QA Checklist

### Phase 1: Manual Capture + Dashboard
| # | Feature | Status | Test |
|---|---------|--------|------|
| 1 | Health check endpoint | LIVE | `GET /api/health` returns 200 |
| 2 | Access code auth | LIVE | `POST /api/auth/verify` with `VBL-2026-PULSE` |
| 3 | Client CRUD | LIVE | `GET /api/clients` returns 8 clients |
| 4 | Matter CRUD | LIVE | `GET /api/matters` returns active matters |
| 5 | Attorney CRUD | LIVE | `GET /api/attorneys` returns 3 attorneys |
| 6 | Brain dump capture | LIVE | `POST /api/capture` with text input |
| 7 | File upload capture | LIVE | `POST /api/capture/upload` with file |
| 8 | Daily review page | LIVE | `/review` with date `2026-02-05` |
| 9 | Approve/correct/reject | LIVE | Review actions update activity status |
| 10 | Approve all high confidence | LIVE | `POST /api/review/approve-day` |
| 11 | Dashboard with profitability | LIVE | `/` with month `2026-02` |
| 12 | Dormant client alerts | LIVE | Sterling Ventures flagged |
| 13 | Mobile-responsive | LIVE | All pages work at 375px |

### Phase 2: Automated Capture
| # | Feature | Status | Test |
|---|---------|--------|------|
| 14 | Google OAuth flow | BUILT — needs Google Cloud credentials | Settings > Connect Google |
| 15 | Gmail sync | BUILT — needs OAuth tokens | `POST /api/sync/google` |
| 16 | Calendar sync | BUILT — needs OAuth tokens | Included in Google sync |
| 17 | Drive sync | BUILT — needs OAuth tokens | Included in Google sync |
| 18 | HighLevel sync | BUILT — needs API key | `POST /api/sync/highlevel` |
| 19 | monday.com sync | BUILT — needs API key | `POST /api/sync/monday` |
| 20 | Sync status page | LIVE | Settings > Integrations |
| 21 | Deduplication | BUILT | source_id prevents duplicate activities |
| 22 | Auto-sync cron (30 min) | BUILT — needs cron trigger slot | wrangler.toml crons commented |

### Phase 3: Intelligence & Reporting
| # | Feature | Status | Test |
|---|---------|--------|------|
| 23 | COGS calculator | LIVE | Powers dashboard analytics |
| 24 | Practice area breakdown | LIVE | `GET /api/analytics/practice-areas` |
| 25 | Pricing intelligence | LIVE | `GET /api/reports/pricing-intelligence` |
| 26 | Attorney efficiency | LIVE | `GET /api/intelligence/attorney-efficiency` |
| 27 | Batch AI attribution | LIVE | `POST /api/intelligence/attribute-pending` |
| 28 | Weekly digest email | BUILT — needs Resend key on Setup page | `POST /api/reports/send-digest` |
| 29 | CSV export | LIVE | `GET /api/reports/export?month=2026-02` |
| 30 | Attribution learning | LIVE | Corrections create rules |

---

## What's Needed to Go Fully Live

| Item | Who | How |
|------|-----|-----|
| **Anthropic API key** | Done | Working — capture and attribution functional |
| **Encryption key** | Done | Set and working |
| **Google Cloud OAuth** | Jason | Go to `/setup` → enter Google Client ID + Secret → click Connect Google |
| **HighLevel API key** | Jason | Go to `/setup` → enter HighLevel API key → Test Connection |
| **monday.com API key** | Jason | Go to `/setup` → enter monday.com API key → Test Connection |
| **Resend API key** | Evan | Sign up at resend.com, verify cafecito-ai.com domain, enter key on `/setup` |
| **Cron triggers** | Evan | Free up cron slot or upgrade Cloudflare plan, uncomment in wrangler.toml |

---

## Quick Start

1. Open **https://profitpulse.cafecito-ai.com**
2. Enter access code: **VBL-2026-PULSE**
3. Set month to **2026-02** to see demo data with real profitability numbers
4. Go to `/capture` — try a brain dump: "Spent 2 hours on the Rodriguez NDA, 30 min call with Garcia about entity formation"
5. Go to `/review` — see today's captured activities, approve/reassign/reject
6. Go to `/settings` — see integration panel, attorney list, attribution rules, export CSV
7. Go to `/setup` — self-service page to enter your own API keys for Google, HighLevel, monday.com

---

*Built by Cafecito AI — March 2026*
*Product spec: ProfitPulse Product Spec Venerable.docx*
