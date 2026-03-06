// Default duration estimates (minutes) by activity type
const DURATION_DEFAULTS: Record<string, number> = {
  'email_sent': 5,
  'email_received': 2,
  'email_attachment': 8,
  'meeting': 30,
  'document_creation': 30,
  'document_edit': 15,
  'phone_call': 15,
  'text_message': 2,
  'crm_update': 3,
  'task_update': 5,
  'research': 20,
  'drafting': 30,
  'communication': 5,
  'review': 15,
  'admin': 10,
  'call': 15,
  'other': 10,
};

export function getDefaultDuration(activityType: string): number {
  return DURATION_DEFAULTS[activityType] || 10;
}
