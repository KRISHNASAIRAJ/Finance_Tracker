import { describe, expect, it } from 'vitest'
import { keysForTable } from '../../lib/realtimeKeys'

describe('keysForTable', () => {
  it('maps conventional tables to [table, userId]', () => {
    expect(keysForTable('transactions', 'u1')).toEqual([['transactions', 'u1']])
    expect(keysForTable('routine_essentials', 'u1')).toEqual([['routine_essentials', 'u1']])
    expect(keysForTable('vehicle_service_issues', 'u1')).toEqual([['vehicle_service_issues', 'u1']])
  })

  it('maps notes v2 tables to the v2 query keys', () => {
    expect(keysForTable('note', 'u1')).toEqual([['notes_v2', 'u1']])
    expect(keysForTable('note_tag', 'u1')).toEqual([['notes_v2', 'u1']])
    expect(keysForTable('folder', 'u1')).toEqual([
      ['note_folders', 'u1'],
      ['notes_v2', 'u1'],
    ])
  })

  it('broad-refreshes daily reports (no persistent query key)', () => {
    expect(keysForTable('daily_reports', 'u1')).toEqual([])
  })
})
