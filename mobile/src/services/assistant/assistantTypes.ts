/**
 * assistantTypes — shared types for the AI voice/text assistant.
 *
 * The assistant parses an utterance (edge function `ai-assistant`) into a
 * registry intent + typed fields, asks for anything required that's
 * missing, previews, then executes through the existing stores.
 */

export type FieldType = 'text' | 'money' | 'number' | 'int' | 'date' | 'time' | 'datetime' | 'enum';

export interface FieldDef {
  name: string;
  label: string;
  type: FieldType;
  required: boolean;
  /** Enum options (canonical values). */
  options?: string[];
  /** Default when the utterance doesn't provide the field. */
  default?: string | number;
  placeholder?: string;
}

export interface ExecContext {
  userId?: string;
}

export interface ViewTarget {
  kind: 'tab' | 'more' | 'finance';
  /** Tab name for kind 'tab' (e.g. 'TasksTab'); screen for more/finance. */
  target: string;
  /** Nested screen inside the tab stack (kind 'tab' only). */
  screen?: string;
  params?: Record<string, any>;
}

export type ExecResult =
  | {
      status: 'done';
      summary: string;
      view?: ViewTarget;
      undo?: () => void | Promise<void>;
      /** Structured answer payload for query intents (big-amount ANSWER card). */
      answer?: { amountPaise: number; budgetPaise?: number; detail?: string };
    }
  | {
      status: 'ambiguous';
      /** Field to fill with the picked candidate id (usually 'taskId'). */
      idField: string;
      candidates: Array<{ id: string; label: string }>;
    }
  | { status: 'error'; message: string };

export interface ActionDef {
  id: string;
  /** Short human label for previews ("Add task"). */
  label: string;
  /** One-line description sent to the model prompt. */
  hint: string;
  fields: FieldDef[];
  execute: (fields: Record<string, any>, ctx: ExecContext) => Promise<ExecResult> | ExecResult;
}

export interface ParsedAction {
  intentId: string;
  fields: Record<string, any>;
  /** Required field names still missing after validation. */
  missing: string[];
  confidence: number;
  /** One factual line worth remembering for the next turn (image readings). */
  memory?: string;
}

export class AssistantParseError extends Error {
  code: 'unknown-intent' | 'network' | 'invalid-response';
  constructor(code: AssistantParseError['code'], message: string) {
    super(message);
    this.code = code;
  }
}
