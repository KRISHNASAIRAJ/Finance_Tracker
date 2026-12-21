/**
 * categoryLearning tests (web) — the user's own history is the model.
 */
import { describe, expect, it } from 'vitest'
import type { Transaction } from '../../types'
import {
  learnedCategory,
  normalizeName,
  suggestForName,
  transactionName,
  transactionNote,
} from '../categoryLearning'

const tx = (over: Partial<Transaction>): Transaction => ({
  id: Math.random().toString(36).slice(2),
  user_id: 'u1',
  type: 'expense',
  amount: 3200,
  currency: 'INR',
  date: '2026-12-01T10:00:00.000Z',
  category: 'Others',
  source: 'manual',
  notes: 'Milk',
  ...over,
})

describe('categoryLearning', () => {
  it('normalizes names for matching', () => {
    expect(normalizeName('  Milk 500ml! ')).toBe('milk 500ml')
    expect(normalizeName('Big-Basket')).toBe('big basket')
  })

  it('splits the name and note parts', () => {
    expect(transactionName(tx({ notes: 'Milk — from BigBasket' }))).toBe('Milk')
    expect(transactionNote(tx({ notes: 'Milk — from BigBasket' }))).toBe('from BigBasket')
    expect(transactionNote(tx({ notes: 'Milk' }))).toBe('')
  })

  it('learns the category of the most recent matching transaction', () => {
    const history = [
      tx({ notes: 'Milk', category: 'Others', date: '2026-11-01T10:00:00.000Z' }),
      tx({ notes: 'Milk', category: 'Grocery', date: '2026-12-10T10:00:00.000Z' }),
      tx({ notes: 'Petrol', category: 'Fuel', date: '2026-12-11T10:00:00.000Z' }),
    ]
    expect(learnedCategory('milk', history)).toBe('Grocery')
    expect(learnedCategory('MILK', history)).toBe('Grocery')
  })

  it('matches containment so "milk 500ml" reuses the "milk" history', () => {
    const history = [tx({ notes: 'Milk', category: 'Grocery' })]
    expect(learnedCategory('milk 500ml', history)).toBe('Grocery')
    expect(learnedCategory('mil', history)).toBeNull()
  })

  it('never mixes income and expense history', () => {
    const history = [tx({ notes: 'Refund', category: 'Shopping', type: 'income' })]
    expect(learnedCategory('refund', history, 'expense')).toBeNull()
    expect(learnedCategory('refund', history, 'income')).toBe('Shopping')
  })

  it('suggests the last price, category and note', () => {
    const history = [
      tx({ notes: 'Milk — from BigBasket', category: 'Grocery', amount: 3250, date: '2026-12-10T10:00:00.000Z' }),
      tx({ notes: 'Milk', category: 'Grocery', amount: 3000, date: '2026-11-10T10:00:00.000Z' }),
    ]
    const s = suggestForName('milk', history)
    expect(s?.category).toBe('Grocery')
    expect(s?.amountPaise).toBe(3250)
    expect(s?.note).toBe('from BigBasket')
    expect(s?.count).toBe(2)
  })

  it('returns null without history', () => {
    expect(suggestForName('milk', [])).toBeNull()
  })
})
