-- ProfitPulse Seed Data: Venerable Business Law
-- Realistic demo data that tells a profitability story

-- Tenant
INSERT INTO tenants (id, firm_name, access_code, owner_email, timezone)
VALUES ('venerable-001', 'Venerable Business Law', 'VBL-2026-PULSE', 'jason@venerablebusinesslaw.com', 'America/New_York');

-- Attorneys
INSERT INTO attorneys (id, tenant_id, name, email, role, hourly_cost_rate)
VALUES
  ('att-jason', 'venerable-001', 'Jason Sampson', 'jason@venerablebusinesslaw.com', 'partner', 175.00),
  ('att-maria', 'venerable-001', 'Maria Chen', 'maria@venerablebusinesslaw.com', 'associate', 85.00),
  ('att-david', 'venerable-001', 'David Park', 'david@venerablebusinesslaw.com', 'associate', 75.00);

-- Clients (8 clients with realistic Tampa Bay businesses)
INSERT INTO clients (id, tenant_id, name, company, email, billing_type, status, lifetime_revenue)
VALUES
  ('cli-rodriguez', 'venerable-001', 'Carlos Rodriguez', 'Rodriguez Family Office', 'carlos@rodriguezfo.com', 'subscription', 'active', 30000),
  ('cli-thompson', 'venerable-001', 'Sarah Thompson', 'Thompson Industries', 'sarah@thompsonindustries.com', 'flat_fee', 'active', 18500),
  ('cli-garcia', 'venerable-001', 'Dr. Ana Garcia', 'Garcia Dental Group', 'ana@garciadental.com', 'subscription', 'active', 18000),
  ('cli-miami', 'venerable-001', 'James Wright', 'Miami Beach Holdings LLC', 'james@miamibeachholdings.com', 'flat_fee', 'active', 12000),
  ('cli-coastal', 'venerable-001', 'Mike Sullivan', 'Coastal Construction Co', 'mike@coastalconstruction.com', 'flat_fee', 'active', 8500),
  ('cli-bright', 'venerable-001', 'Lisa Nguyen', 'Bright Horizons Daycare', 'lisa@brighthorizonsdaycare.com', 'subscription', 'active', 12000),
  ('cli-sterling', 'venerable-001', 'Robert Sterling', 'Sterling Ventures', 'robert@sterlingventures.com', 'flat_fee', 'active', 15000),
  ('cli-parkview', 'venerable-001', 'Dr. Patel', 'Parkview Medical Associates', 'patel@parkviewmedical.com', 'subscription', 'active', 24000);

-- Matters (20 matters across clients)
-- Rodriguez Family Office (subscription $2,500/mo) - heavy user
INSERT INTO matters (id, tenant_id, client_id, title, matter_type, fee_amount, fee_type, status, assigned_attorney_id, opened_date)
VALUES
  ('mat-rod-01', 'venerable-001', 'cli-rodriguez', 'Rodriguez Family Trust Restructure', 'entity_formation', 2500, 'subscription_allocated', 'active', 'att-jason', '2025-11-01'),
  ('mat-rod-02', 'venerable-001', 'cli-rodriguez', 'Rodriguez Holdings Operating Agreement', 'operating_agreement', 2500, 'subscription_allocated', 'active', 'att-maria', '2025-12-15'),
  ('mat-rod-03', 'venerable-001', 'cli-rodriguez', 'Fractional GC - Rodriguez', 'fractional_gc', 2500, 'subscription_allocated', 'active', 'att-jason', '2025-11-01'),

-- Thompson Industries (flat fee) - moderate user
  ('mat-tho-01', 'venerable-001', 'cli-thompson', 'Thompson LLC Formation', 'entity_formation', 3500, 'flat_fee', 'completed', 'att-jason', '2025-10-01'),
  ('mat-tho-02', 'venerable-001', 'cli-thompson', 'Thompson Vendor Agreement Review', 'contract_review', 2500, 'flat_fee', 'active', 'att-maria', '2026-01-10'),
  ('mat-tho-03', 'venerable-001', 'cli-thompson', 'Thompson Employment Handbook', 'contract_review', 4000, 'flat_fee', 'active', 'att-david', '2026-02-01'),

-- Garcia Dental Group (subscription $1,500/mo) - efficient client
  ('mat-gar-01', 'venerable-001', 'cli-garcia', 'Garcia Dental Practice Sale Advisory', 'ma_support', 1500, 'subscription_allocated', 'active', 'att-jason', '2026-01-01'),
  ('mat-gar-02', 'venerable-001', 'cli-garcia', 'Garcia Lease Negotiation', 'contract_review', 1500, 'subscription_allocated', 'active', 'att-maria', '2026-02-01'),

-- Miami Beach Holdings (flat fee) - big one-off project
  ('mat-mia-01', 'venerable-001', 'cli-miami', 'Miami Beach Holdings Entity Formation', 'entity_formation', 5000, 'flat_fee', 'active', 'att-jason', '2026-01-15'),
  ('mat-mia-02', 'venerable-001', 'cli-miami', 'Miami Beach Operating Agreement', 'operating_agreement', 7000, 'flat_fee', 'active', 'att-jason', '2026-01-15'),

-- Coastal Construction (flat fee) - low margin warning
  ('mat-coa-01', 'venerable-001', 'cli-coastal', 'Coastal Construction Dispute Resolution', 'dispute', 3500, 'flat_fee', 'active', 'att-jason', '2026-01-20'),
  ('mat-coa-02', 'venerable-001', 'cli-coastal', 'Coastal Subcontractor Agreements', 'contract_review', 2000, 'flat_fee', 'active', 'att-david', '2026-02-10'),

-- Bright Horizons Daycare (subscription $1,000/mo) - very efficient
  ('mat-bri-01', 'venerable-001', 'cli-bright', 'Bright Horizons Franchise Agreement', 'contract_review', 1000, 'subscription_allocated', 'active', 'att-maria', '2026-01-01'),
  ('mat-bri-02', 'venerable-001', 'cli-bright', 'Bright Horizons Employment Contracts', 'contract_review', 1000, 'subscription_allocated', 'active', 'att-david', '2026-02-15'),

-- Sterling Ventures (flat fee) - dormant (no recent activity)
  ('mat-ste-01', 'venerable-001', 'cli-sterling', 'Sterling Ventures LLC Formation', 'entity_formation', 3500, 'flat_fee', 'completed', 'att-jason', '2025-06-01'),
  ('mat-ste-02', 'venerable-001', 'cli-sterling', 'Sterling Investment Fund OA', 'operating_agreement', 5000, 'flat_fee', 'completed', 'att-jason', '2025-07-15'),

-- Parkview Medical (subscription $2,000/mo)
  ('mat-par-01', 'venerable-001', 'cli-parkview', 'Parkview Partnership Agreement', 'operating_agreement', 2000, 'subscription_allocated', 'active', 'att-jason', '2025-12-01'),
  ('mat-par-02', 'venerable-001', 'cli-parkview', 'Parkview HIPAA Compliance Review', 'contract_review', 2000, 'subscription_allocated', 'active', 'att-maria', '2026-01-15'),
  ('mat-par-03', 'venerable-001', 'cli-parkview', 'Parkview Associate Buy-In Agreement', 'ma_support', 2000, 'subscription_allocated', 'active', 'att-jason', '2026-02-01');

-- Activities: 2-3 weeks of realistic approved activities (Feb 2026)
-- Rodriguez Family Office - HIGH cost (subscription client being overserved)
INSERT INTO activities (id, tenant_id, source, attorney_id, client_id, matter_id, activity_type, description, duration_minutes, occurred_at, confidence, status)
VALUES
  ('act-001', 'venerable-001', 'manual', 'att-jason', 'cli-rodriguez', 'mat-rod-01', 'meeting', 'Client call re trust restructure options', 45, '2026-02-03 10:00:00', 'high', 'approved'),
  ('act-002', 'venerable-001', 'manual', 'att-jason', 'cli-rodriguez', 'mat-rod-01', 'drafting', 'Draft trust amendment documents', 120, '2026-02-03 14:00:00', 'high', 'approved'),
  ('act-003', 'venerable-001', 'manual', 'att-maria', 'cli-rodriguez', 'mat-rod-02', 'drafting', 'Draft operating agreement for Rodriguez Holdings', 90, '2026-02-04 09:00:00', 'high', 'approved'),
  ('act-004', 'venerable-001', 'manual', 'att-jason', 'cli-rodriguez', 'mat-rod-03', 'communication', 'Email chain re quarterly compliance questions', 15, '2026-02-04 16:00:00', 'high', 'approved'),
  ('act-005', 'venerable-001', 'manual', 'att-maria', 'cli-rodriguez', 'mat-rod-02', 'research', 'Research FL LLC member voting provisions', 60, '2026-02-05 10:00:00', 'high', 'approved'),
  ('act-006', 'venerable-001', 'manual', 'att-jason', 'cli-rodriguez', 'mat-rod-01', 'meeting', 'In-person meeting with Carlos and family advisors', 90, '2026-02-06 14:00:00', 'high', 'approved'),
  ('act-007', 'venerable-001', 'manual', 'att-jason', 'cli-rodriguez', 'mat-rod-03', 'review', 'Review third-party vendor contract for Rodriguez office', 45, '2026-02-07 11:00:00', 'high', 'approved'),
  ('act-008', 'venerable-001', 'manual', 'att-maria', 'cli-rodriguez', 'mat-rod-02', 'drafting', 'Revise operating agreement per client feedback', 75, '2026-02-10 09:00:00', 'high', 'approved'),
  ('act-009', 'venerable-001', 'manual', 'att-jason', 'cli-rodriguez', 'mat-rod-01', 'communication', 'Call with CPA regarding tax implications', 30, '2026-02-11 15:00:00', 'high', 'approved'),
  ('act-010', 'venerable-001', 'manual', 'att-jason', 'cli-rodriguez', 'mat-rod-03', 'drafting', 'Draft employment agreement for new Rodriguez hire', 60, '2026-02-12 10:00:00', 'high', 'approved'),
  ('act-011', 'venerable-001', 'manual', 'att-maria', 'cli-rodriguez', 'mat-rod-02', 'communication', 'Email Carlos re OA signature package', 10, '2026-02-13 09:00:00', 'high', 'approved'),
  ('act-012', 'venerable-001', 'manual', 'att-jason', 'cli-rodriguez', 'mat-rod-01', 'meeting', 'Follow-up call re trust timeline', 30, '2026-02-14 16:00:00', 'high', 'approved'),

-- Thompson Industries - moderate cost, good margin
  ('act-013', 'venerable-001', 'manual', 'att-maria', 'cli-thompson', 'mat-tho-02', 'review', 'Review vendor agreement redlines', 45, '2026-02-03 11:00:00', 'high', 'approved'),
  ('act-014', 'venerable-001', 'manual', 'att-maria', 'cli-thompson', 'mat-tho-02', 'drafting', 'Draft vendor agreement comments', 60, '2026-02-04 14:00:00', 'high', 'approved'),
  ('act-015', 'venerable-001', 'manual', 'att-david', 'cli-thompson', 'mat-tho-03', 'drafting', 'Draft employee handbook sections 1-4', 120, '2026-02-05 09:00:00', 'high', 'approved'),
  ('act-016', 'venerable-001', 'manual', 'att-david', 'cli-thompson', 'mat-tho-03', 'research', 'Research FL employment law updates for handbook', 45, '2026-02-06 10:00:00', 'high', 'approved'),
  ('act-017', 'venerable-001', 'manual', 'att-maria', 'cli-thompson', 'mat-tho-02', 'communication', 'Call with Sarah re vendor agreement status', 20, '2026-02-10 11:00:00', 'high', 'approved'),
  ('act-018', 'venerable-001', 'manual', 'att-david', 'cli-thompson', 'mat-tho-03', 'drafting', 'Draft handbook sections 5-8', 90, '2026-02-11 09:00:00', 'high', 'approved'),

-- Garcia Dental - low cost, great margin (efficient client)
  ('act-019', 'venerable-001', 'manual', 'att-jason', 'cli-garcia', 'mat-gar-01', 'meeting', 'Call with Dr. Garcia re practice sale timeline', 30, '2026-02-03 09:00:00', 'high', 'approved'),
  ('act-020', 'venerable-001', 'manual', 'att-maria', 'cli-garcia', 'mat-gar-02', 'review', 'Review commercial lease terms', 30, '2026-02-05 14:00:00', 'high', 'approved'),
  ('act-021', 'venerable-001', 'manual', 'att-jason', 'cli-garcia', 'mat-gar-01', 'communication', 'Email broker re LOI status', 10, '2026-02-10 16:00:00', 'high', 'approved'),
  ('act-022', 'venerable-001', 'manual', 'att-maria', 'cli-garcia', 'mat-gar-02', 'drafting', 'Draft lease amendment request', 45, '2026-02-12 11:00:00', 'high', 'approved'),

-- Miami Beach Holdings - big project, on track
  ('act-023', 'venerable-001', 'manual', 'att-jason', 'cli-miami', 'mat-mia-01', 'drafting', 'Draft articles of organization for MBHLLC', 60, '2026-02-04 10:00:00', 'high', 'approved'),
  ('act-024', 'venerable-001', 'manual', 'att-jason', 'cli-miami', 'mat-mia-02', 'drafting', 'Draft operating agreement for Miami Beach Holdings', 120, '2026-02-05 13:00:00', 'high', 'approved'),
  ('act-025', 'venerable-001', 'manual', 'att-jason', 'cli-miami', 'mat-mia-01', 'communication', 'Email James re entity structure options', 15, '2026-02-06 09:00:00', 'high', 'approved'),
  ('act-026', 'venerable-001', 'manual', 'att-jason', 'cli-miami', 'mat-mia-02', 'meeting', 'Meeting with James and his accountant', 60, '2026-02-10 14:00:00', 'high', 'approved'),
  ('act-027', 'venerable-001', 'manual', 'att-jason', 'cli-miami', 'mat-mia-02', 'drafting', 'Revise OA per meeting feedback', 90, '2026-02-11 10:00:00', 'high', 'approved'),

-- Coastal Construction - HIGH cost, LOW margin (problem client)
  ('act-028', 'venerable-001', 'manual', 'att-jason', 'cli-coastal', 'mat-coa-01', 'meeting', 'Emergency call re subcontractor dispute', 60, '2026-02-03 16:00:00', 'high', 'approved'),
  ('act-029', 'venerable-001', 'manual', 'att-jason', 'cli-coastal', 'mat-coa-01', 'research', 'Research FL construction lien law', 90, '2026-02-04 09:00:00', 'high', 'approved'),
  ('act-030', 'venerable-001', 'manual', 'att-jason', 'cli-coastal', 'mat-coa-01', 'drafting', 'Draft demand letter to subcontractor', 60, '2026-02-05 09:00:00', 'high', 'approved'),
  ('act-031', 'venerable-001', 'manual', 'att-jason', 'cli-coastal', 'mat-coa-01', 'meeting', 'Call with opposing counsel', 45, '2026-02-06 11:00:00', 'high', 'approved'),
  ('act-032', 'venerable-001', 'manual', 'att-david', 'cli-coastal', 'mat-coa-02', 'drafting', 'Draft subcontractor agreement template', 90, '2026-02-07 09:00:00', 'high', 'approved'),
  ('act-033', 'venerable-001', 'manual', 'att-jason', 'cli-coastal', 'mat-coa-01', 'communication', 'Multiple emails with Mike re dispute status', 30, '2026-02-10 08:00:00', 'high', 'approved'),
  ('act-034', 'venerable-001', 'manual', 'att-jason', 'cli-coastal', 'mat-coa-01', 'meeting', 'Settlement negotiation call', 75, '2026-02-11 14:00:00', 'high', 'approved'),
  ('act-035', 'venerable-001', 'manual', 'att-david', 'cli-coastal', 'mat-coa-02', 'review', 'Review and revise subcontractor template', 45, '2026-02-12 09:00:00', 'high', 'approved'),
  ('act-036', 'venerable-001', 'manual', 'att-jason', 'cli-coastal', 'mat-coa-01', 'drafting', 'Draft settlement agreement', 90, '2026-02-13 10:00:00', 'high', 'approved'),

-- Bright Horizons - minimal effort, great margin
  ('act-037', 'venerable-001', 'manual', 'att-maria', 'cli-bright', 'mat-bri-01', 'review', 'Review franchise agreement renewal', 30, '2026-02-04 15:00:00', 'high', 'approved'),
  ('act-038', 'venerable-001', 'manual', 'att-david', 'cli-bright', 'mat-bri-02', 'drafting', 'Draft employment offer letter template', 30, '2026-02-07 14:00:00', 'high', 'approved'),
  ('act-039', 'venerable-001', 'manual', 'att-maria', 'cli-bright', 'mat-bri-01', 'communication', 'Email Lisa re franchise terms question', 10, '2026-02-11 16:00:00', 'high', 'approved'),

-- Parkview Medical - moderate effort
  ('act-040', 'venerable-001', 'manual', 'att-jason', 'cli-parkview', 'mat-par-01', 'drafting', 'Draft partnership agreement amendments', 60, '2026-02-03 13:00:00', 'high', 'approved'),
  ('act-041', 'venerable-001', 'manual', 'att-maria', 'cli-parkview', 'mat-par-02', 'review', 'Review HIPAA compliance documentation', 45, '2026-02-05 11:00:00', 'high', 'approved'),
  ('act-042', 'venerable-001', 'manual', 'att-jason', 'cli-parkview', 'mat-par-03', 'meeting', 'Call with Dr. Patel re associate buy-in structure', 45, '2026-02-06 16:00:00', 'high', 'approved'),
  ('act-043', 'venerable-001', 'manual', 'att-maria', 'cli-parkview', 'mat-par-02', 'drafting', 'Draft HIPAA policy updates', 60, '2026-02-10 09:00:00', 'high', 'approved'),
  ('act-044', 'venerable-001', 'manual', 'att-jason', 'cli-parkview', 'mat-par-03', 'drafting', 'Draft buy-in term sheet', 45, '2026-02-12 14:00:00', 'high', 'approved'),
  ('act-045', 'venerable-001', 'manual', 'att-jason', 'cli-parkview', 'mat-par-01', 'communication', 'Email Dr. Patel re partnership amendments', 10, '2026-02-13 11:00:00', 'high', 'approved');

-- Update client last_activity_date
UPDATE clients SET last_activity_date = '2026-02-14' WHERE id = 'cli-rodriguez';
UPDATE clients SET last_activity_date = '2026-02-11' WHERE id = 'cli-thompson';
UPDATE clients SET last_activity_date = '2026-02-12' WHERE id = 'cli-garcia';
UPDATE clients SET last_activity_date = '2026-02-11' WHERE id = 'cli-miami';
UPDATE clients SET last_activity_date = '2026-02-13' WHERE id = 'cli-coastal';
UPDATE clients SET last_activity_date = '2026-02-11' WHERE id = 'cli-bright';
UPDATE clients SET last_activity_date = '2025-08-15' WHERE id = 'cli-sterling';  -- DORMANT
UPDATE clients SET last_activity_date = '2026-02-13' WHERE id = 'cli-parkview';
