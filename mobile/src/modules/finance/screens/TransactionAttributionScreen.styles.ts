/**
 * TransactionAttributionScreen styles.
 */
import { StyleSheet } from 'react-native';

import { mc, mr } from '../../../shared/theme/meridian';

export const styles = StyleSheet.create({
  summaryCard: { gap: 6 },
  summaryName: { fontSize: 15, fontWeight: '500', color: mc.text, padding: 0 },
  summaryAmount: { fontSize: 26, fontWeight: '600', color: mc.text },

  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: mc.card,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  toggleLabel: { flex: 1, fontSize: 14, fontWeight: '500', color: mc.text },

  sectionLabel: { marginTop: 12, marginBottom: 4 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: mr.chip,
    backgroundColor: mc.chip,
    maxWidth: 180,
  },
  chipActive: { backgroundColor: mc.skyDim },
  chipText: { fontSize: 13, color: mc.textDim },
  chipTextActive: { color: mc.sky, fontWeight: '600' },

  input: {
    backgroundColor: mc.raised,
    borderRadius: 14,
    paddingHorizontal: 12,
    height: 46,
    color: mc.text,
    fontSize: 15,
  },

  entryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: mc.card,
    borderRadius: mr.row,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  entryRowActive: { borderColor: mc.sky },
  entryMain: { flex: 1, minWidth: 0, gap: 3 },
  entryTitle: { fontSize: 14, fontWeight: '500', color: mc.text },
  entrySub: { fontSize: 11.5, color: mc.textDim },
  entryCheck: { fontSize: 16, fontWeight: '700', color: mc.sky },

  cashbackRow: { flexDirection: 'row', gap: 8, marginTop: 8 },
  cashbackInput: { flex: 1 },
  calcRow: { flexDirection: 'row', gap: 6, marginTop: 8, alignItems: 'center' },
  quickInput: { flex: 1, height: 40 },
  calcBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: mc.chip,
  },
  calcText: { fontSize: 13, fontWeight: '700' },
  percentBtn: {
    width: 64,
    height: 46,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: mc.chip,
  },
  percentText: { fontSize: 14, fontWeight: '600', color: mc.text },

  dateTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: mc.raised,
    borderRadius: 14,
    paddingHorizontal: 12,
    height: 46,
  },
  dateText: { fontSize: 15, color: mc.text },

  saveBtn: {
    marginTop: 18,
    height: 50,
    borderRadius: 25,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: mc.red,
  },
  saveText: { fontSize: 16, fontWeight: '600', color: '#FFFFFF' },
});
