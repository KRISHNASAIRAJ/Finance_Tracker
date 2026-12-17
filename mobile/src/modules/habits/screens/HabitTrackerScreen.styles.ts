import { StyleSheet } from 'react-native';
import { mc } from '../../../shared/theme/meridian';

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
  appBarTitle: {
    flex: 1,
    fontSize: 19,
    fontWeight: '500',
    color: mc.text,
  },
  addBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: mc.red,
    alignItems: 'center',
    justifyContent: 'center',
  },

  todayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  todayMain: {
    flex: 1,
    minWidth: 0,
  },
  todayBig: {
    fontSize: 22,
    fontWeight: '500',
    color: mc.text,
    marginTop: 4,
  },
  todaySub: {
    fontSize: 12,
    color: mc.textDim,
    marginTop: 2,
  },
  ringText: {
    fontSize: 12,
    fontWeight: '500',
    color: mc.text,
  },
  habitList: {
    marginTop: 12,
    gap: 2,
  },
  habitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 9,
    paddingRight: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: mc.line,
    backgroundColor: 'transparent',
  },
  circle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: mc.checkbox,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circleDone: {
    backgroundColor: mc.mint,
    borderColor: mc.mint,
  },
  habitEmoji: {
    fontSize: 16,
  },
  habitText: {
    flex: 1,
    fontSize: 15,
    color: mc.text,
  },
  habitTextDone: {
    color: mc.textDim,
    textDecorationLine: 'line-through',
  },
  streakPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: mc.redDim,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
  },
  streakText: {
    fontSize: 12,
    color: mc.redSoft,
    fontWeight: '600',
  },

  monthNav: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  monthBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: mc.raised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthCenter: {
    flex: 1,
    alignItems: 'center',
  },
  monthTitle: {
    fontSize: 17,
    fontWeight: '500',
    color: mc.text,
  },
  monthAvg: {
    fontSize: 12,
    color: mc.textDim,
    marginTop: 2,
  },
  gridRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  gridLabelCell: {
    width: 34,
    alignItems: 'center',
  },
  gridDayCell: {
    width: 22,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gridTodayCol: {
    backgroundColor: mc.redDim,
    borderRadius: 6,
  },
  gridDayText: {
    fontSize: 9,
    color: mc.textDim,
  },
  gridDayTextToday: {
    color: mc.redSoft,
    fontWeight: '700',
  },
  gridCell: {
    width: 22,
    height: 22,
    borderRadius: 6,
    backgroundColor: mc.raised,
    marginVertical: 2,
  },
  gridCellDone: {
    backgroundColor: mc.mint,
  },
  gridCellFuture: {
    opacity: 0.25,
  },
  gridLabelEmoji: {
    fontSize: 13,
  },

  modalOverlay: {
    flex: 1,
    backgroundColor: mc.overlay,
    justifyContent: 'center',
    padding: 26,
  },
  modalCard: {
    backgroundColor: mc.card,
    borderRadius: 26,
    padding: 20,
    gap: 14,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '500',
    color: mc.text,
  },
  modalEmojiRow: {
    flexDirection: 'row',
    gap: 10,
  },
  modalEmojiInput: {
    backgroundColor: mc.raised,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
    color: mc.text,
    fontSize: 16,
    width: 52,
    textAlign: 'center',
  },
  modalInputFlex: {
    flex: 1,
    backgroundColor: mc.raised,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
    color: mc.text,
    fontSize: 15,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
  },
  modalBtn: {
    backgroundColor: mc.red,
    paddingHorizontal: 20,
    paddingVertical: 11,
    borderRadius: 20,
  },
  modalBtnGhost: {
    backgroundColor: 'transparent',
  },
  modalBtnGhostText: {
    fontSize: 14,
    color: mc.redSoft,
    fontWeight: '600',
  },
  modalBtnText: {
    fontSize: 14,
    color: mc.white,
    fontWeight: '600',
  },
});
