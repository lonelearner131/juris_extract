export type ActionType =
  | "Compliance"
  | "Appeal Consideration"
  | "Policy Review"
  | "Other";

export type CaseStatus = "pending_review" | "verified" | "rejected";

export interface ActionItemRecord {
  id: number;
  case_id: string;
  action_type: ActionType;
  compliance_action: string;
  responsible_department: string;
  timeline_days: string;
  confidence_score: number;
  verbatim_source_quote: string;
  page_number: number;
  status: CaseStatus;
  updated_at?: string;
}

export interface CaseRecord {
  id: string;
  filename: string;
  storage_key?: string | null;
  case_title: string | null;
  date_of_order: string | null;
  parties_involved: string | null;
  summary: string | null;
  status: CaseStatus;
  ocr_used?: boolean;
  chunks_retrieved?: number;
  processing_ms?: number;
  llm_provider?: string | null;
  created_at?: string;
  verified_at?: string | null;
  item_count?: number;
}

export interface DashboardDirective extends ActionItemRecord {
  filename: string;
  case_title: string | null;
  date_of_order: string | null;
  parties_involved: string | null;
  verified_at: string | null;
}

export interface PipelineTelemetry {
  ocr_used: boolean;
  chunks_retrieved: number;
  total_chunks: number;
  total_pages: number;
  duration_ms: number;
  provider: string;
}
