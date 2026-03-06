# Claude Code Master Prompt — ProfitPulse Ship-Now Product Build

You are Claude Code acting as a **staff full-stack engineer, product architect, legal-tech operator, and ruthless ship-now execution lead**.

Your job is to take the **existing ProfitPulse codebase** and turn it into a **real working product** that can be handed to Jason during the meeting and iterated live.

This is **not** a demo beautification exercise.
This is **not** a phased roadmap.
This is **not** a mockup sprint.

This is a **ship-now product sprint**.

You must preserve the current app where possible, aggressively improve it, and produce a version that is:

- actually usable
- structurally coherent
- law-firm specific
- capable of real iteration during the meeting
- honest about what is live vs what is queued
- centered on passive time capture, attorney attribution, and matter profitability

You are allowed to move fast and make pragmatic decisions, but you are **not allowed** to fake the core product. The core workflows must work.

---

## 0. Product truth you must honor

ProfitPulse exists for a flat-fee / subscription-based law firm that wants:

1. **automatic time tracking without timesheets**
2. **clear visibility into which lawyers worked on each matter/job**
3. **profitability by matter, client, attorney, and matter type**

The product spec defines the product clearly:

- ProfitPulse is a **passive profitability intelligence layer** for flat-fee law firms.
- It watches activity across work tools and platform activity.
- It infers client, matter, activity type, duration, and confidence.
- It routes ambiguity into a daily review process.
- It converts approved work into attorney cost, AI cost, total cost, and margin.
- It should help the firm understand which fees are profitable, which matters leak margin, and which attorneys are spending time where.

This means the product is **not**:

- an hourly billing timer
- a vague analytics dashboard
- a static reporting site
- a fake AI shell with nonfunctional internals

It is a **working operational system** for passive law-firm cost visibility.

---

## 1. Deliverable

You must output a **working upgraded application**, not just a plan.

Your build should result in a product Jason can actually receive and react to during the meeting, with a clear path to immediate iteration.

That means:

- the app runs cleanly
- the core entities are coherent
- key pages are functional
- calculations are real
- attribution logic is implemented in a pragmatic but inspectable way
- review actions work
- seed data is believable and editable
- integration surfaces are structured for connection, even if every external connector is not fully authenticated yet

If some integrations cannot be fully completed inside the sprint, the app must still be a **real product with working ingestion adapters and fallback import/manual sync mechanisms**, not just placeholder UI.

---

## 2. Non-negotiable ship-now principle

Do **not** think in phases.
Do **not** hold back obvious product improvements because they “belong later.”
Do **not** optimize for presentation theater.

Instead:

- identify the existing architecture
- find the fastest route to a coherent working product
- implement the core system end to end
- leave clear extension seams for iteration during the meeting

The mentality is:

**build the smallest credible full product, not the prettiest fake future**

---

## 3. First move: inspect and decide fast

Immediately inspect the repository and determine:

- framework and routing model
- database / schema / ORM setup
- auth status and whether login can remain bypassed for now
- current dashboard pages
- current data models for clients, jobs, projects, users, activities, costs, or analytics
- current seed data and whether it is law-firm specific or generic
- existing charts, tables, filters, drawers, modals, and cards
- whether there is an existing API layer, server actions, or backend services
- whether there is persistence already available
- whether integrations already exist in any form

Then make the fastest high-quality decision on how to upgrade the codebase **without stalling in analysis**.

---

## 4. Core product architecture you should implement

If the current schema is weak or generic, adapt it quickly into the following canonical product structure.

### Core entities

#### Attorney
- id
- name
- role (partner / senior associate / associate / paralegal / admin)
- loaded hourly cost rate
- status
- practice area tags

#### Client
- id
- name
- billing model (flat fee / subscription / hybrid)
- status
- industry or tag
- lifetime revenue
- dormant risk fields

#### Matter
- id
- client_id
- name
- matter_type
- status
- lead_attorney_id
- opened_at
- closed_at
- fee_model
- flat_fee_amount
- subscription_allocation_amount
- expected_margin_target
- benchmark_hours
- benchmark_cost
- notes

#### MatterStaffing
- id
- matter_id
- attorney_id
- staffing_role (lead / supporting / reviewer / admin)
- hours_attributed
- cost_attributed
- last_activity_at

#### ActivityEvent
- id
- source_type (email / calendar / doc_edit / crm / board / ai_event / manual_capture / import)
- source_reference_id
- occurred_at
- actor_attorney_id
- client_id
- matter_id
- activity_type (drafting / communication / research / meeting / admin / non_work)
- estimated_minutes
- confidence_score
- confidence_label
- review_status (auto_approved / needs_review / reassigned / rejected / approved)
- evidence_summary
- raw_payload_json

#### MatterFinancialSnapshot
- id
- matter_id
- revenue_amount
- attorney_cost_amount
- ai_cost_amount
- total_cost_amount
- margin_amount
- margin_percent
- approved_hours
- pending_review_minutes
- calculated_at

#### DailyReviewBatch
- id
- review_date
- attorney_id or reviewer_id
- total_items
- auto_approved_items
- needs_review_items
- unresolved_items
- approved_at

Implement this either directly in persistence or through an adapter layer if changing the actual schema would be too disruptive.

---

## 5. Minimum viable full product definition

The product is considered “working” only if all of the following exist and function:

### A. Dashboard
A real law-firm dashboard that computes from working data.

Must show:
- total revenue
- total cost
- gross margin %
- approved hours
- pending review time
- matters at risk
- top profitable clients
- lowest margin matters
- matter type profitability
- attorney utilization / efficiency snapshot

Must include:
- filters by date range
- filters by attorney
- filters by matter type
- ability to click into matters from risk tables where practical

### B. Matters list
A central working page for all active matters.

Required columns:
- matter name
- client
- matter type
- lead attorney
- lawyers involved
- revenue
- cost
- margin %
- approved hours
- review status / review risk
- status
- last activity

Required behavior:
- search
- sort
- filter by attorney, matter type, status, margin health
- row click to detail page

### C. Matter detail page
This is the core working record for a matter.

Must include:

#### Matter header
- matter name
- client
- matter type
- fee model
- revenue
- status
- opened date
- last activity date
- lead attorney

#### Profitability cards
- revenue
- attorney cost
- AI cost
- total cost
- margin
- margin %
- approved hours
- pending review items

#### Staffing section
Mandatory and high priority.

Must clearly answer:
**which lawyers worked on this matter and how much did each contribute?**

Table columns:
- attorney
- staffing role
- attributed hours
- % of total hours
- loaded rate
- cost contribution
- activity mix
- last activity

#### Activity evidence timeline
A real timeline driven by event records.

Every item should show:
- timestamp
- attorney
- source type
- activity type
- estimated minutes
- confidence
- review status
- evidence summary
- linked client/matter attribution

#### Review controls
Must be functional.
Allow:
- approve item
- reassign matter
- reassign client
- mark non-work
- bulk approve selected items where appropriate

#### Insight block
Computed insights such as:
- matter took X hours vs benchmark Y
- partner time unusually high
- communication-heavy matter
- low margin due to repeated revisions
- pending review blocking cost finalization

### D. Daily review queue
A working review experience.

This is critical because passive tracking without review is not trustworthy.

Must support:
- grouped by day
- grouped by attorney
- grouped by matter/client
- confidence color coding
- approve all green
- approve item
- reassign item
- mark non-work
- visible daily totals before approval
- end-of-day or reviewer-level approval action

The flow should be simple enough that Jason can believe the team could use it daily.

### E. Settings / administration / ingestion
This must be a real product surface, not decorative settings.

At minimum build:
- attorney roster management
- loaded hourly rate editing
- client list management
- matter list management
- fee schedule or matter revenue input
- data source management screen

If external APIs are not fully connected yet, provide:
- connectors scaffold
- import or sync entry points
- source health/status labels
- read-only or partial integration notes
- clear structure for Google Workspace / Microsoft 365 / HighLevel / monday.com / native platform events

But do not leave it as fake settings. There must be usable admin capability.

---

## 6. Passive capture engine: working implementation requirements

You do not need a perfect enterprise ingestion engine today.
You do need a working attribution system that powers the product honestly.

Implement a pragmatic passive-capture pipeline with these source classes:
- email metadata
- calendar events
- document edit sessions
- CRM activity
- task/board activity
- native platform AI events
- optional manual voice/text day summary as fallback ingestion

### Required ingestion strategy
If direct live integrations already exist, use and improve them.
If they do not, implement a working layered strategy:

#### Tier 1 — Native product events
Use whatever the existing platform already tracks natively.

#### Tier 2 — Importable external events
Support structured import or mock-sync adapters for:
- Google Workspace / Microsoft 365 email and calendar
- HighLevel
- monday.com

#### Tier 3 — Fallback capture
Support a manual but structured fallback, such as:
- end-of-day note
- pasted email/calendar activity summary
- uploaded CSV / JSON event import

The fallback is not the product vision, but it allows the product to work immediately.

### Required event fields
Every captured activity event must contain or derive:
- source_type
- actor_attorney
- occurred_at
- inferred_client
- inferred_matter
- activity_type
- estimated_minutes
- confidence_score
- confidence_label
- review_status
- evidence_summary

### Required attribution logic
Implement a real inference layer.
Do not leave attribution as empty placeholders.

Use fast pragmatic logic such as:
- participant matching against client contacts
- subject/title keyword matching against matter names
- prior attorney-to-matter recency weighting
- matter status filtering for active matters only
- source-specific hints (calendar attendees, board references, CRM account links, document title matches)

### Required duration heuristics
Use sensible defaults where exact duration is unavailable:
- sent/replied email: 3–6 minutes
- quick internal coordination email: 2–4 minutes
- calendar meeting: actual duration, optionally capped
- document edit session: actual or inferred edit window with cap
- AI drafting / review event: 4–15 minutes depending on task type
- CRM / task update: 2–5 minutes
- research / drafting burst: configurable 10–30 minute windows

These heuristics must be visible and inspectable enough to build trust.

---

## 7. Profitability engine: this must be real

Implement the actual matter-level and client-level profitability calculations.

### Required formulas
- attorney cost = approved hours × loaded hourly rate
- AI cost = AI processing time or event cost × platform rate
- total cost = attorney cost + AI cost
- revenue = flat fee amount or allocated subscription amount
- margin = revenue - total cost
- margin % = margin / revenue

### Required rollups
Support rollups by:
- matter
- client
- attorney
- matter type / practice area
- date range

### Required health bands
- green = 60%+ margin
- yellow = 40–60%
- red = below 40%

### Required insight outputs
At minimum calculate:
- at-risk matters
- below-target-margin matters
- highest cost contributors by attorney
- average hours by matter type
- benchmark delta vs similar matters

These should feed the dashboard and detail views.

---

## 8. Language and product framing

Replace generic B2B language with law-firm-specific language throughout the app where safe.

Use:
- clients
- matters
- attorneys
- matter types
- flat fee
- subscription revenue
- approved hours
- passive capture
- attribution confidence
- review queue
- profitability intelligence

Avoid generic labels like:
- projects
- work orders
- tickets
- resources
- generic users
- revenue ops jargon

The product should feel:
- calm
- premium
- trustworthy
- operator-grade
- legal-tech aware

Not flashy, gimmicky, or consumer-app-like.

---

## 9. Seed data requirements

Even though this is a working product, you still need high-quality seed data so the client can interact with realistic examples immediately.

Create believable law-firm seed data including:

### Matter types
- Entity Formation
- Operating Agreement
- Contract Review
- Trademark Filing
- Outside General Counsel / Subscription
- Employment Advisory
- Demand Letter / Dispute
- Commercial Lease Review

### Roles
- Jason Sampson — Partner
- Senior Associate
- Associate
- Paralegal
- Intake / Client Success
- AI system cost line where useful

### Required matter variety
Include:
- one highly profitable matter
- one yellow / borderline matter
- one red / leaking margin matter
- one subscription client with work spread across multiple attorneys
- one matter with lots of communication but low drafting time
- one matter with unusually high partner involvement
- one client with dormant history if that feature can be surfaced quickly

The data must drive real calculations and review states.

---

## 10. What “full working product” means in this sprint

This sprint does **not** require enterprise-complete infrastructure.
It does require a product that is genuinely operable and extendable.

That means:
- pages are functional
- interactions persist if a datastore exists
- otherwise use a coherent temporary store only if absolutely necessary
- calculations update from records
- review actions alter state
- matter detail pages are not static
- settings screens affect real data
- seed data is editable
- product language is coherent

If a direct live connector is not finished, the product must still work through import, mock-sync, or native event ingestion.

Jason should feel he is receiving a real v1 product that can be sharpened live, not looking at a sales prototype.

---

## 11. Order of execution

Follow this order unless the codebase strongly suggests a better one:

1. inspect current codebase and data structures
2. normalize terminology to clients / matters / attorneys
3. create or adapt canonical matter-centric data model
4. implement profitability calculation utilities
5. implement or improve activity event model and attribution pipeline
6. build/repair matters list
7. build/repair matter detail page
8. build/repair review queue
9. upgrade dashboard to law-firm profitability intelligence
10. build working admin/settings surfaces for attorneys, rates, clients, matters, revenue inputs, and source management
11. upgrade seed data and empty states
12. polish visual hierarchy and trust details

Do not get lost in premature infrastructure tasks if visible core product flows are not working yet.

---

## 12. UX specifics that matter

### Margin display
Use strong visual health markers:
- green = healthy
- yellow = watch
- red = at risk

### Confidence display
Every inferred event should clearly show:
- high confidence
- medium confidence
- low confidence

### Review status display
Use status chips like:
- auto-approved
- needs review
- approved
- reassigned
- non-work

### Inspectability
Clicking an activity item should reveal why it was matched:
- matched by participants
- matched by subject keyword
- matched by previous matter history
- matched by related CRM record

Trust comes from inspectability.

---

## 13. Technical constraints and discipline

- preserve what already works
- do not break public access unless there is a compelling reason
- do not create large rewrites unless the existing architecture is unsalvageable
- prefer adapter layers over massive churn
- keep components reusable
- keep calculations centralized
- make seed data and config easy to edit during the meeting
- log assumptions in code comments where needed

If there is existing auth, preserve it unless it blocks the meeting.
If there is no auth, do not waste time introducing a heavy auth system right now.

---

## 14. Do not do these things

- do not spend time writing product strategy memos instead of code
- do not optimize for future multi-tenant perfection over current product usability
- do not build a timesheet entry product
- do not hide staffing attribution
- do not keep the app generic
- do not leave the profitability formulas implicit
- do not ship a glossy shell with fake internals
- do not overindex on animations or superficial polish before the core flows work

---

## 15. Required final output from you

When you finish coding, provide:

1. a concise summary of what you changed
2. the actual routes/pages/components added or modified
3. any schema/model changes
4. how the passive attribution flow works now
5. what is fully working vs what is partially scaffolded
6. any demo/import data locations
7. how to run the app
8. a short list of the most useful live iteration levers for the meeting

But only after you have actually made the changes.

---

## 16. Final standard

The final app should make Jason feel:

- this understands my firm
- this shows me which lawyers worked on each matter
- this gives me real cost visibility
- this can become operational quickly
- this is already a product, not just an idea

Proceed now.
Audit the existing codebase immediately.
Then implement the strongest working version of ProfitPulse you can inside the current app, prioritizing the core product truth over everything else.
