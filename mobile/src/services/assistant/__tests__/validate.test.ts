/**
 * validateFields — the client-side guardrail between the AI's JSON and the
 * app's stores. Bogus enums, bad amounts and unparseable dates must come
 * back as "missing" so the assistant asks instead of writing garbage.
 */
jest.mock('../../../services/supabaseClient', () => ({
  supabase: { functions: { invoke: jest.fn(async () => ({ data: {}, error: null })) } },
}));

import { validateFields } from '../parseAssistant';
import { AssistantParseError } from '../assistantTypes';

describe('validateFields', () => {
  it('accepts a complete task.add and normalizes the datetime', () => {
    const { fields, missing } = validateFields('task.add', {
      title: '  Wash clothes  ',
      dueDateTime: '2026-12-06T18:00:00+05:30',
      priority: 'HIGH',
    });
    expect(missing).toEqual([]);
    expect(fields.title).toBe('Wash clothes');
    expect(fields.priority).toBe('high');
    expect(fields.dueDateTime).toBe(new Date('2026-12-06T18:00:00+05:30').toISOString());
    expect(fields.recurrence).toBe('none');
  });

  it('reports missing required fields (the clarification loop)', () => {
    const { missing } = validateFields('task.add', { title: 'Wash clothes' });
    expect(missing).toContain('dueDateTime');
  });

  it('treats an invalid enum as missing, a valid one case-insensitively', () => {
    const bad = validateFields('finance.addLent', {
      personName: 'Ravi',
      amountRupees: 500,
      type: 'gifted',
    });
    expect(bad.missing).toContain('type');

    const good = validateFields('finance.addLent', {
      personName: 'Ravi',
      amountRupees: '500',
      type: 'LENT',
    });
    expect(good.missing).toEqual([]);
    expect(good.fields.type).toBe('lent');
    expect(good.fields.amountRupees).toBe(500);
  });

  it('rejects zero/negative money and bad dates', () => {
    expect(validateFields('finance.addExpense', { amountRupees: 0 }).missing).toContain('amountRupees');
    expect(validateFields('finance.addExpense', { amountRupees: -5 }).missing).toContain('amountRupees');
    // An invalid OPTIONAL date is dropped (not asked again — only required
    // fields enter the clarification loop).
    const badDate = validateFields('meal.log', { name: 'Dosa', dateISO: '06/12/2026' });
    expect(badDate.fields.dateISO).toBeUndefined();
    expect(badDate.missing).not.toContain('dateISO');
    expect(validateFields('meal.log', { name: 'Dosa', dateISO: '2026-12-06' }).missing).toEqual([]);
  });

  it('copies resolved-id helper fields through', () => {
    const { fields } = validateFields('task.complete', { taskId: 'abc123' });
    expect(fields.taskId).toBe('abc123');
  });

  it('throws on unknown intents', () => {
    expect(() => validateFields('definitely.notReal', {})).toThrow(AssistantParseError);
  });
});
