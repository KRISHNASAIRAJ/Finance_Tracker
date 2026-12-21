/**
 * AddFuelFillScreen — form to log a new fuel fill with amount, liters, odometer,
 * station, and automatic transaction creation.
 *
 * Restyled to the Meridian v2 reference (s27): a large title, flat fields,
 * a vehicle chip, a station dropdown, a PAID VIA segmented row and a
 * sky-tinted estimated-total panel. All logic is unchanged.
 */
import React, { useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TextInput,
  TouchableOpacity,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';

import { mc, mr } from '../../../shared/theme/meridian';
import { Label, PressScale, Screen } from '../../../shared/components/meridian';
import { useGarageStore } from '../store';
import { GarageStackParamList } from '../../../navigation/RootNavigator';
import { useAuth } from '../../../services/AuthProvider';
import CalendarPicker from '../../../shared/components/CalendarPicker';
import { styles } from './AddFuelFillScreen.styles';
import { useKeyboardScrollIntoView } from '../../../shared/hooks/useKeyboardScrollIntoView';

type NavigationProp = NativeStackNavigationProp<GarageStackParamList, 'AddFuelFill'>;

const STATION_OPTIONS = ['HPCL Kondapur', 'HPCL Moinabad', 'Other'];

/** How the fill was paid — "HP Pay" spends the HP Pay wallet. */
const PAYMENT_MODES = [
  { id: 'cash', label: 'Cash' },
  { id: 'upi', label: 'UPI' },
  { id: 'card', label: 'Card' },
  { id: 'hp_pay', label: 'HP Pay' },
] as const;

/** Last recorded price/liter (rupees, editable text) for the vehicle, or ''. */
function lastFuelPriceText(vehicle?: string): string {
  if (!vehicle) return '';
  const paise = useGarageStore.getState().getLastFuelPrice(vehicle);
  if (!paise) return '';
  return (paise / 100).toFixed(2);
}

export default function AddFuelFillScreen() {
  const navigation = useNavigation<NavigationProp>();
  const route = useRoute<RouteProp<GarageStackParamList, 'AddFuelFill'>>();
  const prefill = route.params;
  const { vehicles, addFuelFill } = useGarageStore();
  const { user } = useAuth();
  const { scrollRef: kbScrollRef, onScroll: kbOnScroll, onFocus: kbOnFocus } = useKeyboardScrollIntoView();

  /** The amount actually debited (HP Pay SMS); litres are the estimate. */
  const capturedAmountPaise = prefill?.smsId ? prefill.amountPaise : undefined;
  const initialPriceText = lastFuelPriceText(vehicles[0]);

  const [selectedVehicle, setSelectedVehicle] = useState<string | undefined>(undefined);
  const activeVehicle = selectedVehicle ?? vehicles[0] ?? '';
  const [liters, setLiters] = useState(() => {
    const price = parseFloat(initialPriceText);
    if (!capturedAmountPaise || !(price > 0)) return '';
    return (capturedAmountPaise / 100 / price).toFixed(2);
  });
  const [pricePerLiter, setPricePerLiter] = useState(initialPriceText);
  const [odometer, setOdometer] = useState('');
  const [station, setStation] = useState(() => {
    if (!prefill?.station) return '';
    return STATION_OPTIONS.includes(prefill.station) ? prefill.station : 'Other';
  });
  const [showStationDropdown, setShowStationDropdown] = useState(false);
  const [customStation, setCustomStation] = useState(() => {
    if (!prefill?.station || STATION_OPTIONS.includes(prefill.station)) return '';
    return prefill.station;
  });
  const [fillDate, setFillDate] = useState(new Date());
  const [calendarVisible, setCalendarVisible] = useState(false);
  const [paymentMode, setPaymentMode] = useState<(typeof PAYMENT_MODES)[number]['id']>(
    prefill?.smsId ? 'hp_pay' : 'cash',
  );

  const selectVehicle = (v: string) => {
    const suggestion = lastFuelPriceText(v);
    setPricePerLiter((prev) =>
      prev.trim() === '' || prev === lastFuelPriceText(activeVehicle) ? suggestion : prev
    );
    // A captured amount is fixed: re-derive the litres from this vehicle's rate.
    if (capturedAmountPaise) {
      const price = parseFloat(suggestion);
      if (price > 0) setLiters((capturedAmountPaise / 100 / price).toFixed(2));
    }
    setSelectedVehicle(v);
  };

  const calculatedTotal = () => {
    if (capturedAmountPaise) {
      return `₹${(capturedAmountPaise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2, minimumFractionDigits: 2 })}`;
    }
    const l = parseFloat(liters);
    const p = parseFloat(pricePerLiter);
    if (isNaN(l) || isNaN(p)) return '₹0.00';
    return `₹${(l * p).toLocaleString('en-IN', { maximumFractionDigits: 2, minimumFractionDigits: 2 })}`;
  };

  const handleSubmit = () => {
    if (!activeVehicle) {
      alert('Please add a vehicle first before logging a fuel fill.');
      return;
    }
    const rawLiters = parseFloat(liters);
    const rawPrice = parseFloat(pricePerLiter);
    const rawOdo = parseInt(odometer, 10);

    if (isNaN(rawLiters) || rawLiters <= 0) {
      alert('Please enter valid liters');
      return;
    }
    if (isNaN(rawPrice) || rawPrice <= 0) {
      alert('Please enter a valid price per liter');
      return;
    }
    if (isNaN(rawOdo) || rawOdo <= 0) {
      alert('Please enter a valid odometer reading');
      return;
    }

    const priceInPaise = Math.round(rawPrice * 100);
    // A captured HP Pay amount is the real debit; litres × price only
    // estimates it (pump price rounding), so never invent a different total.
    const totalAmountInPaise = capturedAmountPaise ?? Math.round(rawLiters * priceInPaise);

    const finalStation = station === 'Other' ? customStation.trim() : station;

    const fillId = addFuelFill(
      {
        vehicle: activeVehicle,
        amount: totalAmountInPaise,
        liters: rawLiters,
        pricePerLiter: priceInPaise,
        odometer: rawOdo,
        station: finalStation || undefined,
        date: fillDate.toISOString(),
        paymentMode,
      },
      user?.id
    );
    // The SMS review is done once its fill is saved (lazy require: the
    // finance store and this module must not import each other statically).
    if (prefill?.smsId) {
      try {
        const { useFinanceStore } = require('../../finance/store');
        useFinanceStore.getState().markFuelSmsLogged(prefill.smsId, fillId);
      } catch (e) { __DEV__ && console.warn('[AddFuelFill] SMS link failed', e); }
    }
    navigation.goBack();
  };

  return (
    <Screen scroll={false} bottomInset={0}>
      <KeyboardAvoidingView style={styles.keyboardView} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {/* Large title */}
        <View style={styles.formHeader}>
          <Text style={styles.headerTitle}>Log fuel fill</Text>
          <Text style={styles.headerSubtitle}>Mileage is calculated for you</Text>
        </View>

        <ScrollView
          ref={kbScrollRef}
          onScroll={kbOnScroll}
          scrollEventThrottle={16}
          style={styles.keyboardView}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Vehicle chip */}
          <View style={styles.formSection}>
            <Label style={styles.sectionLabel}>VEHICLE</Label>
            <View style={styles.chipRow}>
              {vehicles.map((v) => {
                const isSelected = activeVehicle === v;
                return (
                  <PressScale
                    key={v}
                    onPress={() => selectVehicle(v)}
                    scale={0.95}
                    style={[styles.vehicleChip, isSelected && styles.vehicleChipActive]}
                    accessibilityLabel={`Select ${v}`}
                  >
                    <Ionicons name="bicycle-outline" size={14} color={isSelected ? mc.redSoft : mc.textDim} />
                    <Text style={[styles.vehicleChipText, isSelected && styles.vehicleChipTextActive]} numberOfLines={1}>
                      {v}
                    </Text>
                  </PressScale>
                );
              })}
            </View>
          </View>

          {/* Fuel station dropdown */}
          <View style={styles.formSection}>
            <Label style={styles.sectionLabel}>FUEL STATION</Label>
            <TouchableOpacity
              style={styles.dropdownButton}
              onPress={() => setShowStationDropdown((v) => !v)}
              activeOpacity={0.7}
              accessibilityLabel="Choose fuel station"
            >
              <Text style={[styles.dropdownText, !station && styles.dropdownPlaceholder]}>
                {station || 'Select fuel station'}
              </Text>
              <Ionicons
                name={showStationDropdown ? 'chevron-up' : 'chevron-down'}
                size={15}
                color={mc.textDim}
              />
            </TouchableOpacity>
            {showStationDropdown && (
              <View style={styles.dropdownMenu}>
                {STATION_OPTIONS.map((opt) => {
                  const isSelected = station === opt;
                  return (
                    <TouchableOpacity
                      key={opt}
                      style={styles.dropdownItem}
                      onPress={() => {
                        setStation(opt);
                        setShowStationDropdown(false);
                      }}
                    >
                      <Text style={[styles.dropdownItemText, isSelected && { color: mc.redSoft, fontWeight: '600' }]}>
                        {opt}
                      </Text>
                      {isSelected ? <Ionicons name="checkmark" size={14} color={mc.redSoft} /> : null}
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}
            {station === 'Other' && (
              <TextInput
                style={[styles.textInput, { marginTop: 8 }]}
                placeholder="Enter petrol bunk name"
                placeholderTextColor={mc.textGhost}
                value={customStation}
                onChangeText={setCustomStation}
                onFocus={kbOnFocus}
              />
            )}
          </View>

          {/* Liters + price */}
          <View style={styles.gridInputs}>
            <View style={[styles.formSection, { flex: 1 }]}>
              <Label style={styles.sectionLabel}>LITERS</Label>
              <TextInput
                style={styles.textInput}
                placeholder="0.00"
                placeholderTextColor={mc.textGhost}
                keyboardType="decimal-pad"
                value={liters}
                onChangeText={setLiters}
                onFocus={kbOnFocus}
              />
            </View>
            <View style={[styles.formSection, { flex: 1 }]}>
              <Label style={styles.sectionLabel}>PRICE PER LITER</Label>
              <TextInput
                style={styles.textInput}
                placeholder="115.62"
                placeholderTextColor={mc.textGhost}
                keyboardType="decimal-pad"
                value={pricePerLiter}
                onChangeText={setPricePerLiter}
                onFocus={kbOnFocus}
              />
            </View>
          </View>

          {/* Odometer */}
          <View style={styles.formSection}>
            <Label style={styles.sectionLabel}>ODOMETER (KM)</Label>
            <TextInput
              style={styles.textInput}
              placeholder="e.g. 5300"
              placeholderTextColor={mc.textGhost}
              keyboardType="number-pad"
              value={odometer}
              onChangeText={setOdometer}
              onFocus={kbOnFocus}
              // A captured fill arrives with amount, price, litres and station
              // filled: the odometer is the one thing only the user knows.
              autoFocus={Boolean(prefill?.smsId)}
            />
          </View>

          {/* Date */}
          <View style={styles.formSection}>
            <Label style={styles.sectionLabel}>DATE</Label>
            <TouchableOpacity
              style={styles.dateTrigger}
              onPress={() => setCalendarVisible(true)}
              activeOpacity={0.8}
              accessibilityLabel="Choose fill date"
            >
              <Ionicons name="calendar-outline" size={17} color={mc.sky} />
              <Text style={styles.dateTriggerText}>
                {fillDate.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
              </Text>
            </TouchableOpacity>
          </View>

          {/* Paid via segmented */}
          <View style={styles.formSection}>
            <Label style={styles.sectionLabel}>PAID VIA</Label>
            <View style={styles.segmented}>
              {PAYMENT_MODES.map((m) => {
                const isSelected = paymentMode === m.id;
                return (
                  <PressScale
                    key={m.id}
                    onPress={() => setPaymentMode(m.id)}
                    scale={0.97}
                    wrapStyle={styles.segmentWrap}
                    style={[styles.segment, isSelected && styles.segmentActive]}
                    accessibilityLabel={`Pay with ${m.label}`}
                  >
                    <Text style={[styles.segmentText, isSelected && styles.segmentTextActive]} numberOfLines={1}>
                      {m.label}
                    </Text>
                  </PressScale>
                );
              })}
            </View>
            {paymentMode === 'hp_pay' && (
              <Text style={styles.hintText}>The HP Pay wallet balance goes down by this amount.</Text>
            )}
          </View>

          {/* Estimated total */}
          <View style={styles.summaryCard}>
            <Text style={styles.summaryLabel}>Estimated total</Text>
            <Text style={styles.summaryValue}>{calculatedTotal()}</Text>
          </View>

          {/* Actions */}
          <PressScale style={styles.submitButton} onPress={handleSubmit} scale={0.98} accessibilityLabel="Log fuel purchase">
            <Text style={styles.submitButtonText}>Log fuel purchase</Text>
          </PressScale>
          <TouchableOpacity style={styles.cancelButton} onPress={() => navigation.goBack()}>
            <Text style={styles.cancelButtonText}>Cancel</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>

      <CalendarPicker
        visible={calendarVisible}
        selected={fillDate}
        onSelect={setFillDate}
        onClose={() => setCalendarVisible(false)}
      />
    </Screen>
  );
}
