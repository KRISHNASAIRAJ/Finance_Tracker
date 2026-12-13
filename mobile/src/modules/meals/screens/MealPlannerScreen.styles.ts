import { STATUS_BAR_TOP_INSET } from '../../../shared/theme/statusBarInset';
import { StyleSheet } from 'react-native';
import { tc, ts, tr, card } from '../../../shared/theme/tracend';
import { wellBg } from '../mealTheme';

const ACCENT = tc.protein;

export const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: tc.canvas,
    paddingTop: STATUS_BAR_TOP_INSET,
  },
  scrollContent: {
    padding: ts.gutter,
    gap: 14,
    paddingBottom: 100,
  },
  aiCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: tc.proteinBg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: `${ACCENT}59`,
    borderRadius: tr.xl,
    padding: 16,
  },
  aiTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: tc.textPrimary,
  },
  aiSub: {
    fontSize: 11,
    color: tc.textMuted,
    marginTop: 2,
  },
  dayCard: {
    ...card,
    padding: 16,
    gap: 12,
  },
  dayCardToday: {
    borderColor: ACCENT,
    backgroundColor: tc.proteinBg,
  },
  dayHeadRow: { flexDirection: 'row', alignItems: 'center' },
  dayTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: tc.textPrimary,
  },
  dayTitleToday: { color: ACCENT },
  daySub: {
    fontSize: 11,
    color: tc.textMuted,
    marginTop: 2,
  },
  slotList: { gap: 4 },
  slotRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: tr.md,
  },
  slotEmoji: { fontSize: 15 },
  slotLabel: {
    fontSize: 9,
    fontWeight: '800',
    color: tc.textMuted,
    letterSpacing: 1.5,
  },
  slotValue: {
    fontSize: 13.5,
    fontWeight: '600',
    color: tc.textPrimary,
    marginTop: 1,
  },
  slotValueDone: {
    color: tc.textMuted,
    textDecorationLine: 'line-through',
    textDecorationColor: ACCENT,
  },
  slotEmpty: {
    fontSize: 12,
    color: tc.textMuted,
  },
  eatBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: ACCENT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  eatBtnDone: {
    backgroundColor: ACCENT,
    borderColor: ACCENT,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  modalCard: {
    width: '100%',
    maxHeight: '80%',
    backgroundColor: tc.surfaceRaised,
    borderRadius: tr.xl,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: tc.border,
    padding: 20,
    gap: 12,
  },
  modalTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: tc.textPrimary,
  },
  modalSearch: {
    backgroundColor: wellBg(0.06),
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: tc.border,
    borderRadius: tr.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: tc.textPrimary,
  },
  recipeList: { maxHeight: 260 },
  recipeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: tc.border,
  },
  recipeTitle: {
    fontSize: 13.5,
    fontWeight: '600',
    color: tc.textPrimary,
  },
  recipeMeta: {
    fontSize: 11,
    color: tc.textMuted,
    marginTop: 1,
  },
  recipeEmpty: {
    fontSize: 12,
    color: tc.textMuted,
    paddingVertical: 12,
    textAlign: 'center',
  },
  customRow: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
  },
  customInput: {
    flex: 1,
    backgroundColor: wellBg(0.06),
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: tc.border,
    borderRadius: tr.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: tc.textPrimary,
  },
  customBtn: {
    backgroundColor: ACCENT,
    borderRadius: tr.md,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  customBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: tc.onAction,
  },
});
