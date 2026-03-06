-- ProfitPulse March 2026 Seed Data
-- Continues the story from February: some clients escalating, Coastal still draining margin

-- Backfill new matter columns (matter_code, budgeted_hours, practice_area)
UPDATE matters SET matter_code = 'ROD-2026-001', budgeted_hours = 20, practice_area = 'estate_planning' WHERE id = 'mat-rod-01';
UPDATE matters SET matter_code = 'ROD-2026-002', budgeted_hours = 15, practice_area = 'corporate' WHERE id = 'mat-rod-02';
UPDATE matters SET matter_code = 'ROD-2026-003', budgeted_hours = 8, practice_area = 'corporate' WHERE id = 'mat-rod-03';
UPDATE matters SET matter_code = 'THO-2026-001', budgeted_hours = 10, practice_area = 'corporate' WHERE id = 'mat-tho-01';
UPDATE matters SET matter_code = 'THO-2026-002', budgeted_hours = 12, practice_area = 'corporate' WHERE id = 'mat-tho-02';
UPDATE matters SET matter_code = 'THO-2026-003', budgeted_hours = 8, practice_area = 'employment' WHERE id = 'mat-tho-03';
UPDATE matters SET matter_code = 'GAR-2026-001', budgeted_hours = 15, practice_area = 'corporate' WHERE id = 'mat-gar-01';
UPDATE matters SET matter_code = 'GAR-2026-002', budgeted_hours = 5, practice_area = 'real_estate' WHERE id = 'mat-gar-02';
UPDATE matters SET matter_code = 'MIA-2026-001', budgeted_hours = 10, practice_area = 'corporate' WHERE id = 'mat-mia-01';
UPDATE matters SET matter_code = 'MIA-2026-002', budgeted_hours = 20, practice_area = 'corporate' WHERE id = 'mat-mia-02';
UPDATE matters SET matter_code = 'COA-2026-001', budgeted_hours = 25, practice_area = 'litigation' WHERE id = 'mat-coa-01';
UPDATE matters SET matter_code = 'COA-2026-002', budgeted_hours = 10, practice_area = 'corporate' WHERE id = 'mat-coa-02';
UPDATE matters SET matter_code = 'BRI-2026-001', budgeted_hours = 5, practice_area = 'corporate' WHERE id = 'mat-bri-01';
UPDATE matters SET matter_code = 'BRI-2026-002', budgeted_hours = 4, practice_area = 'employment' WHERE id = 'mat-bri-02';
UPDATE matters SET matter_code = 'PAR-2026-001', budgeted_hours = 12, practice_area = 'corporate' WHERE id = 'mat-par-01';
UPDATE matters SET matter_code = 'PAR-2026-002', budgeted_hours = 8, practice_area = 'corporate' WHERE id = 'mat-par-02';
UPDATE matters SET matter_code = 'PAR-2026-003', budgeted_hours = 20, practice_area = 'corporate' WHERE id = 'mat-par-03';

-- Rodriguez Family Office - still heavy, trust work wrapping up
INSERT INTO activities (id, tenant_id, source, attorney_id, client_id, matter_id, activity_type, description, duration_minutes, occurred_at, confidence, status, ai_cost)
VALUES
  ('act-m01', 'venerable-001', 'manual', 'att-jason', 'cli-rodriguez', 'mat-rod-01', 'meeting', 'Final trust restructure review with Carlos and tax advisor', 60, '2026-03-02 10:00:00', 'high', 'approved', 0.05),
  ('act-m02', 'venerable-001', 'manual', 'att-maria', 'cli-rodriguez', 'mat-rod-02', 'drafting', 'Finalize Rodriguez Holdings OA execution copy', 45, '2026-03-02 14:00:00', 'high', 'approved', 0.05),
  ('act-m03', 'venerable-001', 'manual', 'att-jason', 'cli-rodriguez', 'mat-rod-03', 'communication', 'Respond to quarterly compliance questions from Carlos', 20, '2026-03-03 09:00:00', 'high', 'approved', 0.05),
  ('act-m04', 'venerable-001', 'manual', 'att-jason', 'cli-rodriguez', 'mat-rod-01', 'drafting', 'Prepare trust amendment signature package', 30, '2026-03-03 15:00:00', 'high', 'approved', 0.05),
  ('act-m05', 'venerable-001', 'manual', 'att-maria', 'cli-rodriguez', 'mat-rod-02', 'communication', 'Email Carlos re OA signing logistics', 10, '2026-03-04 11:00:00', 'high', 'approved', 0.05),

-- Thompson Industries - handbook finishing up
  ('act-m06', 'venerable-001', 'manual', 'att-david', 'cli-thompson', 'mat-tho-03', 'drafting', 'Final handbook revisions per Sarah feedback', 60, '2026-03-02 09:00:00', 'high', 'approved', 0.05),
  ('act-m07', 'venerable-001', 'manual', 'att-maria', 'cli-thompson', 'mat-tho-02', 'review', 'Final review of executed vendor agreement', 20, '2026-03-03 10:00:00', 'high', 'approved', 0.05),
  ('act-m08', 'venerable-001', 'manual', 'att-david', 'cli-thompson', 'mat-tho-03', 'communication', 'Send final handbook to Sarah for review', 10, '2026-03-04 09:00:00', 'high', 'approved', 0.05),

-- Garcia Dental - still very efficient
  ('act-m09', 'venerable-001', 'manual', 'att-jason', 'cli-garcia', 'mat-gar-01', 'meeting', 'Call with potential buyer for Garcia practice', 30, '2026-03-02 11:00:00', 'high', 'approved', 0.05),
  ('act-m10', 'venerable-001', 'manual', 'att-maria', 'cli-garcia', 'mat-gar-02', 'drafting', 'Draft lease amendment final version', 30, '2026-03-03 14:00:00', 'high', 'approved', 0.05),
  ('act-m11', 'venerable-001', 'manual', 'att-jason', 'cli-garcia', 'mat-gar-01', 'communication', 'Email Dr. Garcia re buyer NDA status', 10, '2026-03-04 16:00:00', 'high', 'approved', 0.05),

-- Miami Beach Holdings - wrapping up big project
  ('act-m12', 'venerable-001', 'manual', 'att-jason', 'cli-miami', 'mat-mia-02', 'drafting', 'Final OA revisions for Miami Beach Holdings', 60, '2026-03-02 13:00:00', 'high', 'approved', 0.05),
  ('act-m13', 'venerable-001', 'manual', 'att-jason', 'cli-miami', 'mat-mia-01', 'communication', 'Email James re entity filing confirmation', 15, '2026-03-03 11:00:00', 'high', 'approved', 0.05),
  ('act-m14', 'venerable-001', 'manual', 'att-jason', 'cli-miami', 'mat-mia-02', 'meeting', 'Closing call with James and accountant', 45, '2026-03-04 14:00:00', 'high', 'approved', 0.05),

-- Coastal Construction - STILL bleeding margin, dispute ongoing
  ('act-m15', 'venerable-001', 'manual', 'att-jason', 'cli-coastal', 'mat-coa-01', 'meeting', 'Settlement follow-up call with opposing counsel', 60, '2026-03-02 15:00:00', 'high', 'approved', 0.05),
  ('act-m16', 'venerable-001', 'manual', 'att-jason', 'cli-coastal', 'mat-coa-01', 'drafting', 'Revise settlement terms per Mike feedback', 75, '2026-03-03 09:00:00', 'high', 'approved', 0.05),
  ('act-m17', 'venerable-001', 'manual', 'att-david', 'cli-coastal', 'mat-coa-02', 'drafting', 'Update subcontractor agreement template per new FL rules', 45, '2026-03-03 13:00:00', 'high', 'approved', 0.05),
  ('act-m18', 'venerable-001', 'manual', 'att-jason', 'cli-coastal', 'mat-coa-01', 'communication', 'Multiple calls with Mike re settlement options', 40, '2026-03-04 08:00:00', 'high', 'approved', 0.05),
  ('act-m19', 'venerable-001', 'manual', 'att-jason', 'cli-coastal', 'mat-coa-01', 'meeting', 'In-person meeting with Mike and project manager', 90, '2026-03-04 14:00:00', 'high', 'approved', 0.05),
  ('act-m20', 'venerable-001', 'manual', 'att-jason', 'cli-coastal', 'mat-coa-01', 'drafting', 'Draft revised demand letter', 60, '2026-03-05 09:00:00', 'high', 'approved', 0.05),

-- Bright Horizons - minimal, great margin
  ('act-m21', 'venerable-001', 'manual', 'att-maria', 'cli-bright', 'mat-bri-01', 'communication', 'Email Lisa re franchise renewal confirmation', 10, '2026-03-02 16:00:00', 'high', 'approved', 0.05),
  ('act-m22', 'venerable-001', 'manual', 'att-david', 'cli-bright', 'mat-bri-02', 'review', 'Review updated employment templates', 20, '2026-03-04 10:00:00', 'high', 'approved', 0.05),

-- Parkview Medical - moderate, steady
  ('act-m23', 'venerable-001', 'manual', 'att-jason', 'cli-parkview', 'mat-par-03', 'drafting', 'Draft buy-in agreement first draft', 90, '2026-03-02 09:00:00', 'high', 'approved', 0.05),
  ('act-m24', 'venerable-001', 'manual', 'att-maria', 'cli-parkview', 'mat-par-02', 'review', 'HIPAA policy final review', 30, '2026-03-03 15:00:00', 'high', 'approved', 0.05),
  ('act-m25', 'venerable-001', 'manual', 'att-jason', 'cli-parkview', 'mat-par-03', 'meeting', 'Call with Dr. Patel re buy-in terms', 30, '2026-03-04 16:00:00', 'high', 'approved', 0.05),
  ('act-m26', 'venerable-001', 'manual', 'att-jason', 'cli-parkview', 'mat-par-01', 'communication', 'Email partnership amendment follow-up', 10, '2026-03-05 10:00:00', 'high', 'approved', 0.05);

-- Update last_activity_date for March
UPDATE clients SET last_activity_date = '2026-03-05' WHERE id IN ('cli-rodriguez', 'cli-coastal', 'cli-parkview');
UPDATE clients SET last_activity_date = '2026-03-04' WHERE id IN ('cli-thompson', 'cli-garcia', 'cli-miami', 'cli-bright');
-- Sterling stays dormant at 2025-08-15
