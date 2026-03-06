# ProfitPulse — Brutally Specific Fix List for Claude Code

## Mission
Take the currently deployed ProfitPulse app and turn it into a **real, usable working product for Venerable Business Law**, not a demo shell. The product must deliver the core promise from the spec:

- passively capture work activity from tools attorneys already use
- attribute each activity to the correct **client** and **matter/job**
- identify **which lawyers worked on each matter**
- estimate and approve time with minimal daily effort
- calculate **matter-level** and **client-level** profitability using loaded attorney cost plus AI cost

This is the standard you are building to, straight from the spec: passive data collection, AI attribution to client and matter, daily review grouped by client and matter, and profitability based on attorney cost + AI cost vs flat-fee revenue. fileciteturn3file0L27-L41 fileciteturn3file0L43-L57

---

## Current product reality
The live app already has the following visible routes:

- `/` dashboard
- `/capture`
- `/review`
- `/settings`
- `/setup`
- `/overview`

But it currently feels like an early shell because the top-level screens expose unfinished loading states and do not yet make **matter/job profitability** the core object. The spec, however, explicitly says the system must show **total hours spent by each attorney on a specific matter**, activity type breakdown, and comparisons to average cost by matter type. fileciteturn3file2L76-L83

Your job is to fix that immediately.

---

# NON-NEGOTIABLE PRODUCT REQUIREMENTS

## 1) Add a first-class matter/job model everywhere
The current app appears to be capture/review/dashboard-centric. That is not enough.

You must make **Matter** (or **Job**) a first-class object in the application.

Each matter must support:
- `id`
- `matterCode` (optional but supported)
- `clientId`
- `clientName`
- `matterName`
- `matterType` (entity formation, contract review, employment issue, financing, etc.)
- `status` (active, on hold, complete, archived)
- `feeModel` (`flat_fee`, `subscription_allocated`, `custom`)
- `revenueAmount`
- `budgetedHours` (optional)
- `openedAt`
- `closedAt` (optional)
- `assignedAttorneyIds[]`
- `practiceArea`
- `notes`

### Required result
There must be a visible, usable **Matters page** and **Matter Detail page**.

---

## 2) Add a first-class attorney attribution model
The client’s explicit ask is: **which lawyers worked on each job**.

Every captured activity must support:
- `attorneyId`
- `attorneyName`
- `clientId`
- `matterId`
- `activityType`
- `sourceSystem`
- `sourceRecordId`
- `startedAt`
- `endedAt`
- `durationMinutes`
- `aiCost`
- `confidenceScore`
- `reviewStatus`
- `rawText`
- `explanation` (why the system matched this to this client/matter)

### Required result
Every matter detail page must visibly answer:
- which lawyers worked on this matter
- how many hours/minutes each lawyer contributed
- how much each lawyer cost on this matter
- what types of work they did

This is directly aligned with the spec’s “Per-Matter Cost Breakdown” requirement. fileciteturn3file2L76-L82

---

## 3) Build the real profitability formula into the UI and data pipeline
Use the exact economic model from the spec:

- Attorney Cost = Hours on matter × loaded hourly rate
- AI Cost = AI processing time on matter × platform rate
- Total Cost = Attorney Cost + AI Cost
- Revenue = Flat fee amount or allocated subscription portion
- Margin = Revenue − Total Cost
- Margin % = Margin / Revenue × 100

This formula must exist in code and feed every page that references profitability. fileciteturn3file1L3-L19

### Required result
For every matter, calculate and show:
- revenue
- attorney cost
- AI cost
- total cost
- margin dollars
- margin percent
- alert band: green / yellow / red

Thresholds from spec:
- green: 60%+ margin
- yellow: 40–60%
- red: below 40% fileciteturn3file2L66-L75

---

# PAGE-BY-PAGE FIX LIST

## A. DASHBOARD (`/`)

### Problem
The dashboard currently has the right high-level intent, but it does not yet feel sufficiently populated, matter-centric, or trustworthy.

### What must exist on the dashboard after this sprint

#### 1. KPI strip at top
Replace any placeholder or unstable loading states with a fully populated KPI strip:
- Total Revenue
- Total Cost
- Total Margin
- Margin %
- Active Matters
- Reviewed Today
- Unattributed Items
- Red Matters

Each KPI card must:
- never show `Loading...` for more than a brief skeleton state
- never show `—` without an empty-state explanation
- include tooltip or helper text
- use deterministic formatting for dollars and percentages

#### 2. Profitability table
Create a main dashboard table with these columns:
- Client
- Matter
- Matter Type
- Revenue
- Attorney Cost
- AI Cost
- Total Cost
- Margin
- Margin %
- Status Band
- Lead Attorney
- Last Activity

Behavior:
- sortable by margin %, revenue, cost, and last activity
- searchable by client or matter
- filterable by attorney, matter type, status band, and date range
- each row clickable into matter detail

#### 3. Alerts / exceptions module
Must show:
- Red matters (losing money)
- Yellow matters (watch closely)
- Low-confidence unattributed activities
- Matters exceeding average cost for matter type

This maps directly to the spec’s outlier and pricing-intelligence direction. fileciteturn3file2L82-L100

#### 4. Attorney efficiency section
Add a secondary section showing:
- Attorney
- Total approved hours
- Avg hours per matter
- Avg margin on matters staffed
- % of items auto-approved vs manually corrected

The spec explicitly calls for attorney efficiency visibility. fileciteturn3file2L84-L90

### Acceptance criteria for dashboard
- no visible placeholder metrics during normal use
- table rows populated from real app state / backend data model
- matter rows are clickable
- margin colors are visually obvious and consistent
- dashboard can be used as the home screen in a client meeting

---

## B. MATTERS LIST (`/matters`) — MUST BE ADDED

### Why this page is mandatory
The current app does not visibly center the product around matters/jobs, but the client’s need and the spec both do.

### Create this page now
Page title: `Matters`

#### Top controls
- search bar
- filters: status, attorney, matter type, client, margin band
- date range
- export CSV button
- add matter button

#### Table columns
- Matter Name
- Matter Code
- Client
- Matter Type
- Fee Model
- Revenue
- Approved Hours
- Attorneys
- Attorney Cost
- AI Cost
- Total Cost
- Margin
- Margin %
- Status
- Last Activity

#### Row behavior
- clicking a row opens matter detail page
- hover reveals quick actions: edit, archive, open review items

### Acceptance criteria for matters page
- page exists in nav
- page loads real data
- page is filterable and searchable
- page makes it obvious this system understands jobs/matters, not just generic activity capture

---

## C. MATTER DETAIL (`/matters/[id]`) — MUST BE ADDED

### This is the single most important page in the product
This page must answer Jason’s question instantly: **Which lawyers worked on this job, for how long, and did we make money?**

### Required page layout

#### Header section
Show:
- Matter Name
- Matter Code
- Client Name
- Matter Type
- Status
- Lead Attorney
- Revenue / fee model
- Opened date
- Last activity date

#### Profitability summary cards
Show:
- Revenue
- Attorney Cost
- AI Cost
- Total Cost
- Margin
- Margin %
- status badge (green/yellow/red)

#### Staffing table
Columns:
- Attorney
- Role
- Approved Hours
- Drafting Hours
- Meeting Hours
- Research Hours
- Communication Hours
- Admin Hours
- Loaded Rate
- Attorney Cost
- % of Matter Time

This is directly tied to the spec requirement that the product show **total hours spent by each attorney on a specific matter** and activity type breakdown. fileciteturn3file2L76-L82

#### Activity timeline
A chronological list of approved and pending activities with:
- timestamp
- attorney
- source system
- activity type
- duration
- confidence
- review status
- raw summary text
- attribution explanation

#### Comparison / benchmark module
Show:
- This matter took X hours vs average Y for this matter type
- This matter cost $X vs average $Y for this matter type
- This matter’s margin is X% vs average Y% for this matter type

This comes straight from the spec’s matter-type comparison requirement. fileciteturn3file2L80-L83

#### Actions panel
Include buttons for:
- Edit matter
- Reassign activities
- View pending review items for this matter
- Export matter report

### Acceptance criteria for matter detail
- staffing table is real, not mocked
- attorney cost rollups match approved activities × loaded rates
- the page can be screenshared live as the core proof of value

---

## D. CAPTURE (`/capture`)

### Problem
The current capture page is directionally right, but too generic. It must feel like the entry point into a structured matter attribution system.

### Required fixes

#### 1. Attorney context must be explicit
At the top of capture, show:
- current attorney
- date/time
- capture source (manual text, voice transcript, imported event)

If attorney identity is not obvious, the captured work has less credibility.

#### 2. Parsing output must become a structured preview
When user enters a brain dump, parse into a table of candidate activities:
- activity summary
- attorney
- client match
- matter match
- activity type
- estimated minutes
- confidence score
- status band

#### 3. Let one brain dump create multiple entries
Example: “worked on Acme LLC formation, then reviewed the Beta vendor agreement, then met with Gamma.”
The parser must split this into multiple activities.

#### 4. Add save destinations
User must be able to:
- save all to review queue
- edit individual lines before save
- mark line as internal / non-work

#### 5. Add attribution explanation
For each parsed line, include a subtle “why this match?” explanation using participants, subject text, recent matter history, or matter keywords.

### Acceptance criteria for capture
- one text input can yield multiple structured activities
- each line has client + matter + attorney + duration + confidence
- saved items appear in review immediately
- no generic “AI parsed activities” shell without usable row data

---

## E. REVIEW (`/review`)

### Problem
The spec says daily review is the only required human interaction and should take 2–3 minutes. That means this page has to be exceptional. fileciteturn3file0L43-L53

### Required design and behavior

#### 1. Group review items by attorney → client → matter
This hierarchy is essential.
Do not show a flat undifferentiated list if you can avoid it.

#### 2. Use confidence color bands exactly
- Green = auto-approved / high confidence
- Yellow = review suggested / medium confidence
- Red = manual attribution required / low confidence fileciteturn3file0L45-L53

#### 3. Each review row must show
- activity summary
- attorney
- client
- matter
- activity type
- duration
- source system
- confidence label
- why the AI matched it
- approve / edit / reassign / mark non-work actions

#### 4. Add bulk actions
At minimum:
- approve all green items
- approve all items for matter
- approve all items for attorney/day
- reassign selected items

#### 5. Add matter reassignment UX
When an item is yellow or red, user must be able to:
- choose a different client
- choose a different matter
- create a new matter inline if necessary
- save correction for future attribution learning

This directly aligns with the spec’s idea that the AI improves as the team corrects misattributions. fileciteturn3file0L39-L41

#### 6. Add one-tap “Approve Day”
At top or bottom of each attorney/day group, add a prominent approve action.
This is explicitly in the spec. fileciteturn3file0L43-L53

### Acceptance criteria for review
- page is clearly grouped and scannable
- correction is fast
- low-confidence items can be reassigned without friction
- approved items immediately flow into matter profitability

---

## F. SETTINGS (`/settings`)

### Problem
Settings currently appears too lightweight for a real law-firm operating system.

### Required settings sections

#### 1. Attorneys
Table columns:
- attorney name
- title/role
- loaded hourly cost
- default practice area
- active/inactive
- connected systems

Allow:
- add attorney
- edit loaded rate
- deactivate attorney

This is non-negotiable because attorney loaded rates are part of the core profitability formula. fileciteturn3file1L91-L99

#### 2. Clients
Table columns:
- client name
- active matters
- fee model(s)
- total revenue
- margin
- last activity

Allow:
- add/edit/archive client

#### 3. Matters
Table columns:
- matter name
- client
- matter type
- fee model
- revenue amount
- assigned attorneys
- status

Allow:
- add/edit/archive matter
- bulk import matters

The spec explicitly says the client/matter list is one of the required setup inputs. fileciteturn3file1L91-L97

#### 4. Fee schedules
Admin surface for:
- flat fee amount by matter type
- subscription allocation defaults
- override by client/matter

#### 5. Attribution rules / memory
Add a management surface for saved corrections, for example:
- if sender domain + keywords map to Acme
- if doc title includes “Formation” and contact is X, default to matter Y

#### 6. AI cost settings
Add a simple field for platform AI cost rate or rule so total cost is not hard-coded invisibly.

### Acceptance criteria for settings
- attorney rates editable
- matters manageable
- fee schedules manageable
- admin can realistically maintain the economics of the system without dev help

---

## G. SETUP / INTEGRATIONS (`/setup`)

### Problem
The setup page is directionally strong, but it needs to feel safer, clearer, and more operationally real.

### Required fixes

#### 1. For every integration, show:
- connection status
- last successful sync
- last attempted sync
- record counts pulled
- test connection action
- reconnect action

#### 2. Separate OAuth flows from API key entry
Do not mix them loosely.
Make it visually clear which integrations are:
- OAuth-based
- API key-based
- webhook-based

#### 3. Add “What we read” disclosure per integration
Examples pulled from the spec:
- Google Workspace: email metadata, calendar events, document edit history
- HighLevel: calls, texts, pipeline activity
- monday.com: task updates, time-on-task, board activity by matter fileciteturn3file0L3-L23

#### 4. Add sync preview
After a successful connection, show sample pulled records so the client knows the system is actually working.

### Acceptance criteria for setup
- integrations feel connected, not theoretical
- page builds trust with an operations-minded buyer
- user can understand what data is used for attribution

---

# CROSS-CUTTING SYSTEM FIXES

## 1. Kill all embarrassing loading and placeholder states
Search the repo for and remove or tighten:
- `Loading...`
- `—`
- placeholder metric shells left visible too long
- empty tables with no explanatory copy

### Rule
No client-facing page should ever look unfinished.
Use:
- skeleton loaders
- empty states with clear explanation
- cached previous values where possible

---

## 2. Seed real believable data if needed, but through the real data model
If the live connectors are not fully wired for the meeting, do **not** fake UI in disconnected ways.
Instead, seed the actual database/state with believable:
- attorneys
- clients
- matters
- activities
- approved review items
- profitability outputs

This way the product is still a real working product and can be iterated live.

Use law-firm-realistic matter names like:
- Acme Holdings LLC Formation
- Beta Vendor Agreement Review
- Gamma Employment Separation Matter
- Delta SAFE Financing Docs

And lawyers like:
- Jason Sampson
- Associate Attorney
- Paralegal / Ops

---

## 3. Ensure end-to-end data flow actually works
The flow must be real:
1. create/import matter
2. capture activity
3. parse into candidate items
4. review / approve
5. approved activity lands on matter
6. matter rolls into client and dashboard profitability

If any page exists without this flow working, fix the flow first.

---

## 4. Add drill-through consistency
From dashboard:
- click matter → matter detail
- click attorney → attorney view or filtered table
- click review issue count → filtered review page

This must feel like one coherent product, not disconnected screens.

---

## 5. Implement benchmark logic
The spec explicitly calls for matter-type comparison and outlier detection. fileciteturn3file2L80-L90

At minimum, add helper functions for:
- avg hours by matter type
- avg cost by matter type
- avg margin by matter type
- outlier threshold flagging (e.g. > 1.5x average cost or hours)

Display these benchmarks on matter detail and optionally dashboard.

---

## 6. Build dormant client hooks, even if lightweight
The spec includes dormant client alerts and reactivation lists. fileciteturn3file2L102-L108

You do not need a full CRM module right now, but at minimum:
- compute last matter date per client
- flag no activity for 6 / 12 / 18 months
- show dormant list on dashboard or reports

---

# DATA MODEL REQUIREMENTS

At minimum, ensure these entities exist in a coherent schema:

## attorneys
- id
- name
- email
- role
- loadedHourlyRate
- active

## clients
- id
- name
- industry (optional)
- status
- subscriptionAmount (optional)
- createdAt

## matters
- id
- clientId
- matterCode
- name
- matterType
- feeModel
- revenueAmount
- status
- openedAt
- closedAt

## activities
- id
- sourceSystem
- sourceRecordId
- attorneyId
- clientId
- matterId
- activityType
- summary
- rawText
- startedAt
- endedAt
- durationMinutes
- aiCost
- confidenceScore
- reviewStatus
- attributionReason

## review_corrections
- id
- activityId
- originalClientId
- originalMatterId
- correctedClientId
- correctedMatterId
- correctedBy
- correctedAt
- correctionReason

## matter_metrics (materialized or computed)
- matterId
- approvedHours
- attorneyCost
- aiCost
- totalCost
- revenue
- margin
- marginPercent
- benchmarkHoursDelta
- benchmarkCostDelta

---

# UI / UX RULES

## Navigation
Primary nav should include at least:
- Dashboard
- Matters
- Capture
- Review
- Settings
- Setup

`Matters` must not be buried.

## Language
Use law-firm-native language consistently:
- Matter / Job
- Attorney
- Client
- Flat Fee
- Margin
- Review Queue
- Approved Hours

Avoid generic SaaS/internal-tool language like “records,” “entities,” or “items” where a legal ops term is more appropriate.

## Visual hierarchy
The app should feel operational, not experimental.
Use:
- strong KPI hierarchy
- color-banded profitability states
- compact tables with readable density
- minimal dead space
- obvious click targets for drill-through

---

# ENGINEERING PRIORITY ORDER

Do the work in this order:

1. Add / verify core data model for matters, activities, attorney rates, profitability.
2. Make review approval actually write approved activity to matter/client/attorney rollups.
3. Add Matters list page.
4. Add Matter detail page.
5. Fix Dashboard to be matter-first and populated.
6. Upgrade Capture preview and Review UX.
7. Expand Settings for rates, matters, fee schedules.
8. Improve Setup trust and sync visibility.
9. Remove placeholder/loading embarrassment across app.

Do **not** spend time polishing minor visuals before the data flow and matter views are real.

---

# DEFINITION OF DONE

The build is only “done enough to hand to Jason” when all of the following are true:

- I can open the app and immediately see populated profitability metrics.
- I can click into a **Matters** page and see all active matters/jobs.
- I can click one matter and see exactly **which lawyers worked on it**, how much time they spent, and how much that cost.
- I can capture a work summary and watch it become structured activities.
- I can review and approve those activities.
- After approval, the matter’s hours, cost, and margin update.
- Attorney loaded rates are editable.
- Matter revenue is editable.
- The dashboard flags losing matters and outliers.
- No page looks like a half-built shell.

If those conditions are not true, keep working.

---

# FINAL INSTRUCTION TO CLAUDE CODE

Treat this as a **ship-now product correction sprint**, not a brainstorm.

Do not respond with a plan only.
Inspect the codebase, identify the relevant routes/components/models, and implement the fixes directly.
Prefer modifying the existing app over proposing a greenfield rewrite.
Preserve what already works, but aggressively fill the missing matter-centric and profitability-critical gaps.

The product promise is simple:
**passive capture → attorney + matter attribution → daily approval → matter profitability**

Make the application actually deliver that.
