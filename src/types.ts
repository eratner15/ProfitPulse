export interface Env {
  DB: D1Database;
  STORAGE: R2Bucket;
  ANTHROPIC_API_KEY: string;
  RESEND_API_KEY: string;
  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET: string;
  HIGHLEVEL_API_KEY: string;
  MONDAY_API_KEY: string;
  ENCRYPTION_KEY: string;
  ENVIRONMENT: string;
  // Docket Suite entitlements (all optional — absent = standalone mode)
  ENTITLEMENTS_URL?: string;      // e.g. https://lawyer.cafecito-ai.com
  DOCKET_ACCOUNT_ID?: string;     // venerable-gc tenant id for this install
  ENTITLEMENTS_API_KEY?: string;  // wrangler secret, same value as venerable-gc
}

export interface Tenant {
  id: string;
  firm_name: string;
  access_code: string;
  owner_email: string | null;
  timezone: string;
  created_at: string;
  settings: string;
}

export interface Attorney {
  id: string;
  tenant_id: string;
  name: string;
  email: string;
  role: string;
  hourly_cost_rate: number;
  is_active: number;
  created_at: string;
}

export interface Client {
  id: string;
  tenant_id: string;
  name: string;
  company: string | null;
  email: string | null;
  billing_type: string;
  status: string;
  first_matter_date: string | null;
  last_activity_date: string | null;
  lifetime_revenue: number;
  notes: string | null;
  created_at: string;
}

export interface Matter {
  id: string;
  tenant_id: string;
  client_id: string;
  title: string;
  matter_type: string;
  fee_amount: number | null;
  fee_type: string;
  status: string;
  opened_date: string;
  closed_date: string | null;
  assigned_attorney_id: string | null;
  notes: string | null;
  matter_code: string | null;
  budgeted_hours: number | null;
  practice_area: string | null;
  created_at: string;
}

export interface Activity {
  id: string;
  tenant_id: string;
  source: string;
  source_id: string | null;
  attorney_id: string | null;
  client_id: string | null;
  matter_id: string | null;
  activity_type: string;
  description: string;
  duration_minutes: number;
  occurred_at: string;
  confidence: string;
  status: string;
  raw_data: string | null;
  ai_reasoning: string | null;
  corrected_from: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  ai_cost: number;
  created_at: string;
}

export interface AttributionRequest {
  tenant_id: string;
  activity: {
    source: string;
    raw_description: string;
    participants: string[];
    timestamp: string;
    duration_hint?: number;
    metadata: Record<string, any>;
  };
  context: {
    clients: { id: string; name: string; company: string; email: string }[];
    matters: { id: string; client_id: string; title: string; matter_type: string; status: string }[];
    attorneys: { id: string; name: string; email: string }[];
    rules: { match_value: string; client_id: string; matter_id?: string; rule_type: string }[];
  };
}

export interface AttributionResult {
  client_id: string | null;
  matter_id: string | null;
  attorney_id: string | null;
  activity_type: string;
  description: string;
  duration_minutes: number;
  confidence: 'high' | 'medium' | 'low';
  reasoning: string;
}
