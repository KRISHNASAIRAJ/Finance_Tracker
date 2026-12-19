import { StyleSheet } from 'react-native';
import { mc, mr } from '../../../shared/theme/meridian';

export const styles = StyleSheet.create({
  appBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    height: 52,
  },
  iconButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: mc.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoText: {
    flex: 1,
    fontSize: 19,
    fontWeight: '500',
    color: mc.text,
  },
  appBarSpacer: {
    width: 38,
  },

  summaryCard: {
    alignItems: 'center',
  },
  summaryValue: {
    fontSize: 36,
    fontWeight: '500',
    color: mc.text,
    marginVertical: 4,
  },
  summaryBar: {
    marginBottom: 10,
  },
  summaryBreakdown: {
    flexDirection: 'row',
    gap: 18,
  },
  summaryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  summaryDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  summaryChipLabel: {
    fontSize: 13,
    color: mc.textDim,
  },
  summaryChipValue: {
    fontSize: 13,
    color: mc.text,
    fontWeight: '500',
  },

  sectionTitle: {
    marginTop: 6,
    marginBottom: 8,
    marginLeft: 4,
  },
  accountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: 'transparent',
  },
  accountDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: mc.line,
  },
  accountMain: {
    flex: 1,
    minWidth: 0,
  },
  accountTitle: {
    fontSize: 15,
    color: mc.text,
  },
  minBar: {
    height: 4,
    borderRadius: 2,
    backgroundColor: mc.track,
    marginVertical: 5,
    overflow: 'hidden',
  },
  minBarFill: {
    height: 4,
    borderRadius: 2,
  },
  minLabel: {
    fontSize: 11,
    color: mc.textDim,
  },
  accountAmount: {
    fontSize: 15,
    fontWeight: '500',
    color: mc.text,
  },
  warningContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: mc.redDim,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 8,
  },
  warningText: {
    flex: 1,
    fontSize: 12,
    color: mc.redSoft,
  },
  emptyState: {
    alignItems: 'center',
    paddingVertical: 24,
  },
  emptyText: {
    fontSize: 14,
    color: mc.textDim,
  },

  modalOverlay: {
    flex: 1,
    backgroundColor: mc.overlay,
    justifyContent: 'center',
    padding: 24,
  },
  modalContent: {
    backgroundColor: mc.card,
    borderRadius: mr.card,
    padding: 20,
    gap: 12,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '500',
    color: mc.text,
  },
  modalSubtitle: {
    fontSize: 13,
    color: mc.textDim,
    marginTop: -6,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: mc.raised,
    borderRadius: 12,
    paddingHorizontal: 14,
  },
  inputPrefix: {
    fontSize: 20,
    color: mc.textDim,
  },
  textInput: {
    flex: 1,
    color: mc.text,
    fontSize: 20,
    paddingVertical: 12,
  },
  quickMathGroup: {
    gap: 8,
  },
  quickMathLabel: {
    fontSize: 10,
    letterSpacing: 1,
    color: mc.textFaint,
  },
  quickMathInput: {
    backgroundColor: mc.raised,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    color: mc.text,
    fontSize: 15,
  },
  quickMathRow: {
    flexDirection: 'row',
    gap: 10,
  },
  quickMathBtn: {
    width: 44,
    height: 40,
    borderRadius: 12,
    backgroundColor: mc.raised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickMathBtnText: {
    fontSize: 20,
    fontWeight: '600',
  },
  modalButtons: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 18,
    marginTop: 4,
  },
  modalBtnTextCancel: {
    fontSize: 14,
    color: mc.textDim,
  },
  modalBtnTextSave: {
    fontSize: 14,
    color: mc.redSoft,
    fontWeight: '600',
  },
});
