import { STATUS_BAR_TOP_INSET } from '../../../shared/theme/statusBarInset';
import { StyleSheet } from 'react-native';
import { colors } from '../../../shared/theme/colors';
import { rounded, spacing } from '../../../shared/theme/spacing';
import { tc } from '../../../shared/theme/tracend';
import { IS_LIGHT } from '../../../shared/theme/themeMode';

export const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
    paddingTop: STATUS_BAR_TOP_INSET,
  },
  appBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.containerPadding,
    paddingVertical: 8,
    gap: 8,
  },
  appBarTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: 17,
    fontWeight: '700',
    color: colors.onSurface,
  },
  appBarSide: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hintText: {
    fontSize: 11,
    color: (IS_LIGHT ? 'rgba(20,19,16,0.35)' : 'rgba(255,255,255,0.35)'),
    textAlign: 'center',
    letterSpacing: 0.5,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: (IS_LIGHT ? 'rgba(20,19,16,0.06)' : 'rgba(255,255,255,0.06)'),
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    padding: spacing.containerPadding,
    gap: spacing.stackGapMd,
    paddingBottom: 100,
  },
  activeBanner: {
    borderRadius: rounded.xl,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: (IS_LIGHT ? 'rgba(20,19,16,0.3)' : 'rgba(139,149,255,0.3)'),
    padding: 18,
    overflow: 'hidden',
    gap: 6,
  },
  activeLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: (IS_LIGHT ? 'rgba(20,19,16,0.9)' : 'rgba(139,149,255,0.9)'),
    letterSpacing: 2,
  },
  activeTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: (IS_LIGHT ? '#141310' : '#FFFFFF'),
    letterSpacing: -0.3,
  },
  activeCount: {
    fontSize: 12,
    color: tc.textMuted,
  },
  yearCard: {
    backgroundColor: (IS_LIGHT ? 'rgba(20,19,16,0.05)' : 'rgba(255,255,255,0.05)'),
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: (IS_LIGHT ? 'rgba(20,19,16,0.12)' : 'rgba(255,255,255,0.12)'),
    borderRadius: rounded.xl,
    padding: 16,
    gap: 12,
  },
  yearCardActive: {
    borderColor: (IS_LIGHT ? 'rgba(20,19,16,0.45)' : 'rgba(139,149,255,0.45)'),
    backgroundColor: (IS_LIGHT ? 'rgba(20,19,16,0.07)' : 'rgba(139,149,255,0.07)'),
  },
  yearHeadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  yearBadge: {
    width: 56,
    height: 34,
    borderRadius: 12,
    backgroundColor: (IS_LIGHT ? 'rgba(20,19,16,0.07)' : 'rgba(255,255,255,0.07)'),
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: (IS_LIGHT ? 'rgba(20,19,16,0.15)' : 'rgba(255,255,255,0.15)'),
    alignItems: 'center',
    justifyContent: 'center',
  },
  yearBadgeText: {
    fontSize: 13,
    fontWeight: '800',
    color: (IS_LIGHT ? 'rgba(20,19,16,0.8)' : 'rgba(255,255,255,0.8)'),
  },
  yearBadgeTextActive: { color: (IS_LIGHT ? '#D9380D' : '#8b95ff') },
  yearTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: tc.textPrimary,
  },
  yearNow: {
    fontSize: 10,
    fontWeight: '800',
    color: (IS_LIGHT ? '#D9380D' : '#8b95ff'),
    letterSpacing: 1.5,
    marginTop: 2,
  },
  yearDone: {
    fontSize: 10,
    color: (IS_LIGHT ? 'rgba(255,75,31,0.75)' : 'rgba(79,219,204,0.75)'),
    marginTop: 2,
    letterSpacing: 0.5,
  },
  itemList: { gap: 8 },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  itemDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: (IS_LIGHT ? 'rgba(20,19,16,0.2)' : 'rgba(255,255,255,0.2)'),
    marginTop: 5,
  },
  itemDotDone: { backgroundColor: (IS_LIGHT ? 'rgba(255,75,31,0.8)' : 'rgba(79,219,204,0.8)') },
  itemText: {
    flex: 1,
    fontSize: 13,
    color: tc.textPrimary,
    lineHeight: 18,
  },
  itemTextDone: {
    color: tc.textMuted,
  },
  addItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 4,
    paddingLeft: 17,
  },
  addItemText: {
    fontSize: 12,
    color: (IS_LIGHT ? 'rgba(20,19,16,0.8)' : 'rgba(139,149,255,0.8)'),
    fontWeight: '600',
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
    backgroundColor: (IS_LIGHT ? '#FFFFFF' : '#14141F'),
    borderRadius: rounded.xl,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: (IS_LIGHT ? 'rgba(20,19,16,0.12)' : 'rgba(255,255,255,0.12)'),
    padding: 20,
    gap: 12,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: (IS_LIGHT ? '#141310' : '#FFFFFF'),
  },
  modalInput: {
    backgroundColor: (IS_LIGHT ? 'rgba(20,19,16,0.06)' : 'rgba(255,255,255,0.06)'),
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: (IS_LIGHT ? 'rgba(20,19,16,0.14)' : 'rgba(255,255,255,0.14)'),
    borderRadius: rounded.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: tc.textPrimary,
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
    justifyContent: 'flex-end',
  },
  modalBtn: {
    backgroundColor: (IS_LIGHT ? '#FF4B1F' : '#8b95ff'),
    borderRadius: rounded.md,
    paddingHorizontal: 20,
    paddingVertical: 10,
  },
  modalBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: (IS_LIGHT ? '#FFFFFF' : '#0A0A10'),
  },
  modalBtnGhost: {
    backgroundColor: (IS_LIGHT ? 'rgba(20,19,16,0.06)' : 'rgba(255,255,255,0.06)'),
  },
  modalBtnGhostText: {
    fontSize: 13,
    fontWeight: '700',
    color: tc.textMuted,
  },
});
