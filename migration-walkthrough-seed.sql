-- Add 4th attorney (paralegal)
INSERT OR IGNORE INTO attorneys (id, tenant_id, name, email, role, hourly_cost_rate)
VALUES ('att-sarah', 'venerable-001', 'Sarah Martinez', 'sarah@venerablebusinesslaw.com', 'paralegal', 45.00);

-- Add pending activities for today (2026-03-06) to populate Review page
INSERT OR IGNORE INTO activities (id, tenant_id, source, attorney_id, client_id, matter_id, activity_type, description, duration_minutes, occurred_at, confidence, status, ai_cost)
VALUES
  ('act-p01', 'venerable-001', 'manual', 'att-jason', 'cli-rodriguez', 'mat-rod-03', 'communication', 'Email Carlos re quarterly tax election deadlines', 15, '2026-03-06 09:00:00', 'high', 'pending', 0.05),
  ('act-p02', 'venerable-001', 'manual', 'att-maria', 'cli-thompson', 'mat-tho-02', 'review', 'Review Thompson vendor agreement final redlines from opposing counsel', 45, '2026-03-06 09:30:00', 'high', 'pending', 0.05),
  ('act-p03', 'venerable-001', 'manual', 'att-jason', 'cli-coastal', 'mat-coa-01', 'meeting', 'Call with Mike Sullivan re settlement counter-offer from opposing party', 60, '2026-03-06 10:00:00', 'high', 'pending', 0.05),
  ('act-p04', 'venerable-001', 'manual', 'att-david', 'cli-coastal', 'mat-coa-02', 'drafting', 'Draft revised subcontractor indemnification clause', 40, '2026-03-06 10:30:00', 'medium', 'pending', 0.05),
  ('act-p05', 'venerable-001', 'manual', 'att-sarah', 'cli-parkview', 'mat-par-02', 'admin', 'Organize HIPAA compliance documents for Dr. Patel review package', 30, '2026-03-06 11:00:00', 'high', 'pending', 0.05),
  ('act-p06', 'venerable-001', 'manual', 'att-jason', 'cli-miami', 'mat-mia-02', 'communication', 'Email James Wright re final OA execution logistics', 10, '2026-03-06 11:30:00', 'high', 'pending', 0.05),
  ('act-p07', 'venerable-001', 'manual', 'att-maria', 'cli-garcia', 'mat-gar-01', 'research', 'Research comparable dental practice sale terms in FL market', 35, '2026-03-06 13:00:00', 'medium', 'pending', 0.05),
  ('act-p08', 'venerable-001', 'manual', 'att-jason', 'cli-parkview', 'mat-par-03', 'drafting', 'Draft buy-in agreement Schedule A — valuation methodology', 75, '2026-03-06 14:00:00', 'high', 'pending', 0.05),
  ('act-p09', 'venerable-001', 'manual', 'att-david', 'cli-bright', 'mat-bri-02', 'review', 'Review updated Bright Horizons employment agreement templates', 25, '2026-03-06 15:00:00', 'high', 'pending', 0.05),
  ('act-p10', 'venerable-001', 'manual', 'att-sarah', 'cli-rodriguez', 'mat-rod-02', 'admin', 'Prepare Rodriguez Holdings OA signature package and filing checklist', 20, '2026-03-06 15:30:00', 'high', 'pending', 0.05),
  ('act-p11', 'venerable-001', 'manual', 'att-jason', 'cli-coastal', 'mat-coa-01', 'drafting', 'Draft response to opposing counsel mediation proposal', 50, '2026-03-06 16:00:00', 'medium', 'pending', 0.05),
  ('act-p12', 'venerable-001', 'manual', 'att-maria', NULL, NULL, 'communication', 'Unattributed incoming call — discuss new matter with potential referral', 15, '2026-03-06 16:30:00', 'low', 'pending', 0.05);
