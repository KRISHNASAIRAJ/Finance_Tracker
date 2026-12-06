/**
 * Entity types — mirrors the Supabase schema (columns snake_case in DB,
 * camelCase here). All monetary amounts in paise (integers).
 *
 * Split by domain (finance / garage / tasks / wealth / personal / meals /
 * life / lists / care / misc); this barrel re-exports everything so
 * existing `from '../types'` imports keep working.
 */

export type * from './finance';
export type * from './garage';
export type * from './tasks';
export type * from './wealth';
export type * from './personal';
export type * from './meals';
export type * from './life';
export type * from './lists';
export type * from './care';
export type * from './misc';
