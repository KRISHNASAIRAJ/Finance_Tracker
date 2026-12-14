import { StyleSheet } from 'react-native';
import { mc, mr } from '../../../shared/theme/meridian';

export const styles = StyleSheet.create({
  appBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    height: 52,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: mc.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  appBarTitle: {
    flex: 1,
    fontSize: 19,
    fontWeight: '500',
    color: mc.text,
  },
  appBarSpacer: {
    width: 38,
  },

  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  monthValue: {
    fontSize: 34,
    fontWeight: '500',
    color: mc.text,
    marginTop: 2,
  },
  metaText: {
    fontSize: 13,
    color: mc.textDim,
    marginTop: 4,
  },
  walletIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: mc.violetDim,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chart: {
    marginTop: 8,
    alignSelf: 'stretch',
  },
  monthLabels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 6,
  },
  monthLabel: {
    fontSize: 11,
    color: mc.textDim,
  },

  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: mc.red,
    borderRadius: 26,
    paddingVertical: 16,
  },
  addBtnText: {
    fontSize: 16,
    fontWeight: '500',
    color: mc.white,
  },

  sectionLabel: {
    marginTop: 6,
    marginBottom: 8,
    marginLeft: 4,
  },
  loadItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  loadItemDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: mc.line,
  },
  loadDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: mc.mint,
  },
  loadMain: {
    flex: 1,
    minWidth: 0,
  },
  loadAmt: {
    fontSize: 15,
    fontWeight: '500',
    color: mc.text,
  },
  loadDt: {
    fontSize: 12,
    color: mc.textDim,
    marginTop: 2,
  },
  loadNotes: {
    fontSize: 11,
    color: mc.textFaint,
    fontStyle: 'italic',
    marginTop: 2,
  },
  loadActions: {
    flexDirection: 'row',
    gap: 14,
  },
  emptyWrap: {
    alignItems: 'center',
    paddingVertical: 24,
  },
  emptyText: {
    fontSize: 14,
    color: mc.text,
    marginTop: 8,
  },
  emptySub: {
    fontSize: 12,
    color: mc.textDim,
    marginTop: 4,
  },

  mOverlay: {
    flex: 1,
    backgroundColor: mc.overlay,
    justifyContent: 'center',
    padding: 24,
  },
  mCard: {
    backgroundColor: mc.card,
    borderRadius: mr.card,
    padding: 20,
    gap: 12,
  },
  mTitle: {
    fontSize: 18,
    fontWeight: '500',
    color: mc.text,
  },
  inpGrp: {
    gap: 6,
  },
  inpLabel: {
    fontSize: 10,
    letterSpacing: 1,
    color: mc.textFaint,
  },
  inp: {
    backgroundColor: mc.raised,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: mc.text,
    fontSize: 15,
  },
  sliderAmount: {
    fontSize: 32,
    fontWeight: '600',
    color: mc.text,
    paddingVertical: 4,
  },
  sliderHint: {
    fontSize: 11,
    color: mc.textFaint,
  },
  mBtns: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 18,
    marginTop: 4,
  },
  mCancelTxt: {
    fontSize: 14,
    color: mc.textDim,
  },
  mSaveTxt: {
    fontSize: 14,
    color: mc.redSoft,
    fontWeight: '600',
  },
});
