import { StyleSheet } from 'react-native';
import { mc, mr } from '../../../shared/theme/meridian';

export const styles = StyleSheet.create({
  keyboardView: { flex: 1 },
  formHeader: {
    paddingHorizontal: 2,
    marginBottom: 14,
  },
  headerTitle: {
    fontSize: 26,
    fontWeight: '500',
    color: mc.text,
  },
  headerSubtitle: {
    fontSize: 12,
    color: mc.textDim,
    marginTop: 4,
  },
  scrollContent: {
    paddingHorizontal: 2,
    paddingBottom: 40,
    gap: 16,
  },
  formSection: {
    gap: 8,
  },
  sectionLabel: {
    paddingHorizontal: 4,
  },
  gridInputs: {
    flexDirection: 'row',
    gap: 10,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: 2,
  },
  vehicleChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: mc.raised,
    borderRadius: mr.chip,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  vehicleChipActive: {
    backgroundColor: mc.redDim,
    borderColor: mc.redDim,
  },
  vehicleChipText: {
    fontSize: 13,
    color: mc.textDim,
  },
  vehicleChipTextActive: {
    color: mc.redSoft,
    fontWeight: '600',
  },
  textInput: {
    backgroundColor: mc.card,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 13,
    fontSize: 15,
    color: mc.text,
  },
  dropdownButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: mc.card,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  dropdownText: {
    fontSize: 15,
    color: mc.text,
  },
  dropdownPlaceholder: {
    color: mc.textGhost,
  },
  dropdownMenu: {
    backgroundColor: mc.raised,
    borderRadius: 18,
    paddingVertical: 4,
    marginTop: 2,
  },
  dropdownItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  dropdownItemText: {
    fontSize: 15,
    color: mc.text,
  },
  dateTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: mc.card,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  dateTriggerText: {
    fontSize: 15,
    color: mc.text,
  },
  segmented: {
    flexDirection: 'row',
    backgroundColor: mc.card,
    borderRadius: 20,
    padding: 4,
    gap: 2,
  },
  segmentWrap: {
    flex: 1,
  },
  segment: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 9,
    borderRadius: 16,
  },
  segmentActive: {
    backgroundColor: mc.red,
  },
  segmentText: {
    fontSize: 13,
    color: mc.textDim,
  },
  segmentTextActive: {
    color: mc.white,
    fontWeight: '500',
  },
  hintText: {
    fontSize: 11,
    color: mc.textDim,
    paddingHorizontal: 4,
  },
  summaryCard: {
    backgroundColor: mc.skyDim,
    borderRadius: mr.row,
    paddingVertical: 18,
    alignItems: 'center',
    gap: 4,
  },
  summaryLabel: {
    fontSize: 12,
    color: mc.sky,
    opacity: 0.85,
  },
  summaryValue: {
    fontSize: 34,
    fontWeight: '500',
    color: mc.sky,
  },
  submitButton: {
    backgroundColor: mc.red,
    borderRadius: 22,
    paddingVertical: 15,
    alignItems: 'center',
    marginTop: 2,
  },
  submitButtonText: {
    fontSize: 16,
    fontWeight: '500',
    color: mc.white,
  },
  cancelButton: {
    alignItems: 'center',
    paddingVertical: 12,
  },
  cancelButtonText: {
    fontSize: 14,
    color: mc.textDim,
  },
});
