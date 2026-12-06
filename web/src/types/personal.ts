// personal types — split from the types barrel (see index.ts).

export interface DailyReportSection {
  title: string
  body: string
}

export interface DailyReportContent {
  headline: string
  summary: string
  sections: DailyReportSection[]
  disclaimer: string
}

export interface DailyReport {
  id: string
  reportDate: string
  mode: 'evening' | 'morning'
  content: DailyReportContent
}

// ─── Personal ────────────────────────────────────────────

export interface Goal2026 {
  id: string
  user_id: string
  title: string
  is_completed: boolean
  created_at?: string
  updated_at?: string
}

export interface Note {
  id: string
  user_id: string
  title: string
  content?: string | null
  folder?: string | null
  pinned?: boolean | null
  deleted_at?: string | null
  created_at?: string
  updated_at?: string
}
