/**
 * CardSmsInboxScreen styles — Meridian v2 tokens (see shared/theme/meridian).
 */
import { StyleSheet } from 'react-native';

import { alpha, mc, mr } from '../../../shared/theme/meridian';

export const styles = StyleSheet.create({
  // Header
  appBar: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
  iconButton: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  logoText: { flex: 1, fontSize: 20, fontWeight: '500', color: mc.text },
  appBarSpacer: { width: 36 },

  // Summary
  summaryCard: { gap: 12 },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between' },
  summaryStat: { gap: 2 },
  summaryValue: { fontSize: 22, fontWeight: '500', color: mc.text },
  summaryLabel: { fontSize: 10, letterSpacing: 1, color: mc.textDim, fontWeight: '500' },
  privacyText: { fontSize: 11.5, lineHeight: 17, color: mc.textDim },

  // Permission setup
  setupCard: { padding: 0 },
  permRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  permDivider: { borderTopWidth: 1, borderTopColor: mc.line },
  permText: { flex: 1, fontSize: 13.5, color: mc.text },
  permOk: { fontSize: 12, color: mc.mint, fontWeight: '600' },
  permBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: mr.chip,
    backgroundColor: mc.chip,
  },
  permBtnText: { fontSize: 12, color: mc.text, fontWeight: '600' },
  setupHint: {
    fontSize: 11,
    lineHeight: 16,
    color: mc.textFaint,
    paddingHorizontal: 14,
    paddingBottom: 12,
  },

  // Sections
  sectionTitle: { marginTop: 10, marginBottom: 6 },
  emptyText: { fontSize: 13, color: mc.textDim, lineHeight: 19 },

  // OTP questions
  otpCard: { marginBottom: 8, gap: 8 },
  otpHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  otpTitle: { flex: 1, fontSize: 13, fontWeight: '600', color: mc.text },
  otpTime: { fontSize: 11, color: mc.textDim },
  otpSub: { fontSize: 12.5, lineHeight: 18, color: mc.textDim },
  otpButtons: { flexDirection: 'row', gap: 8, marginTop: 2 },
  otpYes: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: mr.chip,
    backgroundColor: alpha(mc.mint, 0.16),
  },
  otpYesText: { color: mc.mint, fontSize: 12.5, fontWeight: '600', textAlign: 'center' },
  otpNo: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: mr.chip,
    backgroundColor: alpha(mc.red, 0.16),
  },
  otpNoText: { color: mc.red, fontSize: 12.5, fontWeight: '600', textAlign: 'center' },

  // Rows
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    backgroundColor: mc.card,
    borderRadius: mr.row,
    marginBottom: 8,
  },
  rowIcon: { width: 36, height: 36, borderRadius: mr.tile, alignItems: 'center', justifyContent: 'center' },
  rowMain: { flex: 1, minWidth: 0, gap: 3 },
  rowTitle: { fontSize: 14, fontWeight: '500', color: mc.text },
  rowSub: { fontSize: 11.5, color: mc.textDim },
  rowRight: { alignItems: 'flex-end', gap: 4 },
  rowAmount: { fontSize: 14, fontWeight: '600', color: mc.text },
  rowStatus: { fontSize: 10.5, color: mc.textFaint },
  undoText: { fontSize: 11, color: mc.sky, fontWeight: '600', marginTop: 2 },

  // Confirm sheet
  sheetOverlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: mc.overlay },
  sheet: {
    backgroundColor: mc.card,
    borderTopLeftRadius: mr.card,
    borderTopRightRadius: mr.card,
    padding: 18,
    paddingBottom: 28,
    gap: 6,
  },
  sheetTitle: { fontSize: 18, fontWeight: '600', color: mc.text },
  sheetSub: { fontSize: 11.5, color: mc.textDim, lineHeight: 16, marginBottom: 4 },
  sheetLabel: {
    fontSize: 10,
    letterSpacing: 1,
    color: mc.textDim,
    fontWeight: '600',
    marginTop: 8,
  },
  kindRow: { flexDirection: 'row', gap: 8 },
  kindBtn: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderRadius: mr.chip,
    backgroundColor: mc.chip,
  },
  kindBtnActive: { backgroundColor: alpha(mc.sky, 0.16) },
  kindText: { color: mc.textDim, fontSize: 13, fontWeight: '500' },
  kindTextActive: { color: mc.sky, fontWeight: '700' },
  sheetInput: {
    backgroundColor: mc.raised,
    borderRadius: 14,
    paddingHorizontal: 12,
    height: 46,
    color: mc.text,
    fontSize: 15,
  },
  cardChips: { gap: 8, paddingVertical: 2 },
  cardChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: mr.chip,
    backgroundColor: mc.chip,
    maxWidth: 220,
  },
  cardChipActive: { backgroundColor: alpha(mc.sky, 0.16) },
  cardChipText: { fontSize: 12, color: mc.textDim },
  cardChipTextActive: { color: mc.sky, fontWeight: '600' },
  sheetButtons: { flexDirection: 'row', gap: 10, marginTop: 16 },
  sheetBtn: { flex: 1, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  sheetBtnCancel: { backgroundColor: mc.chip },
  sheetBtnCancelText: { color: mc.textDim, fontWeight: '600' },
  sheetBtnSave: { backgroundColor: mc.sky },
  sheetBtnSaveText: { color: mc.ink, fontWeight: '700' },
});
