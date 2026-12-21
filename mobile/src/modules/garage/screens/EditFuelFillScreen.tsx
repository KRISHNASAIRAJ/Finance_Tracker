/**
 * EditFuelFillScreen — edit an existing fuel fill entry with amount, liters,
 * odometer, station, and date fields.
 */
import React, { useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  SafeAreaView,
  TextInput,
  TouchableOpacity,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  StatusBar,
  Alert,
} from 'react-native';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';

import { colors } from '../../../shared/theme/colors';
import { spacing, rounded } from '../../../shared/theme/spacing';
import CalendarPicker from '../../../shared/components/CalendarPicker';
import { useGarageStore } from '../store';
import { GarageStackParamList } from '../../../navigation/RootNavigator';
import { useAuth } from '../../../services/AuthProvider';
import { styles } from './EditFuelFillScreen.styles';
import { useKeyboardScrollIntoView } from '../../../shared/hooks/useKeyboardScrollIntoView';
import { sanitizeMoneyInput } from '../../../shared/moneyInput';

type EditFuelFillRouteProp = RouteProp<GarageStackParamList, 'EditFuelFill'>;
type NavigationProp = NativeStackNavigationProp<GarageStackParamList, 'EditFuelFill'>;

const STATION_OPTIONS = ['HPCL Kondapur', 'HPCL Moinabad', 'Other'];

/** How the fill was paid — "HP Pay" spends the HP Pay wallet. */
const PAYMENT_MODES = [
  { id: 'cash', label: 'Cash' },
  { id: 'upi', label: 'UPI' },
  { id: 'card', label: 'Card' },
  { id: 'hp_pay', label: 'HP Pay' },
];

export default function EditFuelFillScreen() {
  const navigation = useNavigation<NavigationProp>();
  const route = useRoute<EditFuelFillRouteProp>();
  const { fillId } = route.params ?? {};

  const { fills, vehicles, editFuelFill, deleteFuelFill } = useGarageStore();
  const { user } = useAuth();
  const fill = fills.find((f) => f.id === fillId);

  // Hooks before the not-found return (see EditTransactionScreen): a
  // fill deleted elsewhere while mounted must not change hook count.
  const [selectedVehicle, setSelectedVehicle] = useState(fill?.vehicle ?? '');
  const [liters, setLiters] = useState(fill ? fill.liters.toString() : '');
  const [pricePerLiter, setPricePerLiter] = useState(fill ? (fill.pricePerLiter / 100).toString() : '');
  const [odometer, setOdometer] = useState(fill ? fill.odometer.toString() : '');
  const [station, setStation] = useState(fill?.station || '');
  const [showStationDropdown, setShowStationDropdown] = useState(false);
  const [customStation, setCustomStation] = useState(
    STATION_OPTIONS.includes(fill?.station || '') ? '' : (fill?.station || '')
  );
  const [note, setNote] = useState(fill?.note || '');
  const [fillDate, setFillDate] = useState(fill ? new Date(fill.date) : new Date());
  const [calendarVisible, setCalendarVisible] = useState(false);
  const [paymentMode, setPaymentMode] = useState(fill?.paymentMode || 'cash');
  const { scrollRef: kbScrollRef, onScroll: kbOnScroll, onFocus: kbOnFocus } = useKeyboardScrollIntoView();

  if (!fill) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.errorState}>
          <Text style={styles.errorText}>Fuel log not found</Text>
          <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()}>
            <Text style={styles.backButtonText}>Go Back</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  const handleSubmit = () => {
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
    const totalAmountInPaise = Math.round(rawLiters * priceInPaise);

    const finalStation = station === 'Other' ? customStation.trim() : station;

    editFuelFill(fill.id, {
      vehicle: selectedVehicle,
      amount: totalAmountInPaise,
      liters: rawLiters,
      pricePerLiter: priceInPaise,
      odometer: rawOdo,
      station: finalStation || undefined,
      note: note.trim() || undefined,
      date: fillDate.toISOString(),
      paymentMode,
    }, user?.id);

    navigation.goBack();
  };

  // Dynamically calculate estimated total cost
  const calculatedTotal = () => {
    const l = parseFloat(liters);
    const p = parseFloat(pricePerLiter);
    if (isNaN(l) || isNaN(p)) return '₹0.00';
    return `₹${(l * p).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        style={styles.keyboardView}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView ref={kbScrollRef} onScroll={kbOnScroll} scrollEventThrottle={16} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          {/* Header */}
          <View style={styles.formHeader}>
            <Text style={styles.headerTitle}>Edit Fuel Fill</Text>
            <Text style={styles.headerSubtitle}>Modify details or location</Text>
          </View>

          {/* Vehicle Selector */}
          <View style={styles.formSection}>
            <Text style={styles.inputLabel}>SELECT VEHICLE</Text>
            <View style={styles.tabRow}>
              {vehicles.map((v) => {
                const isSelected = selectedVehicle === v;
                return (
                  <TouchableOpacity
                    key={v}
                    style={[styles.tabButton, isSelected && styles.tabButtonActive]}
                    onPress={() => setSelectedVehicle(v)}
                  >
                    <Text style={[styles.tabText, isSelected && styles.tabTextActive]}>{v}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* Input Fields */}
          <View style={styles.gridInputs}>
            <View style={[styles.formSection, { flex: 1 }]}>
              <Text style={styles.inputLabel}>LITERS</Text>
              <TextInput
                style={styles.textInput}
                placeholder="0.00"
                placeholderTextColor={colors.onSurfaceVariant}
                keyboardType="decimal-pad"
                value={liters}
                onChangeText={(text) => setLiters(sanitizeMoneyInput(text))}
                onFocus={kbOnFocus}
                maxLength={12}
              />
            </View>

            <View style={[styles.formSection, { flex: 1 }]}>
              <Text style={styles.inputLabel}>PRICE / LITER</Text>
              <TextInput
                style={styles.textInput}
                placeholder="₹0.00"
                placeholderTextColor={colors.onSurfaceVariant}
                keyboardType="decimal-pad"
                value={pricePerLiter}
                onChangeText={(text) => setPricePerLiter(sanitizeMoneyInput(text))}
                onFocus={kbOnFocus}
                maxLength={12}
              />
            </View>
          </View>

          <View style={styles.formSection}>
            <Text style={styles.inputLabel}>ODOMETER READING (KM)</Text>
            <TextInput
              style={styles.textInput}
              placeholder="e.g. 42150"
              placeholderTextColor={colors.onSurfaceVariant}
              keyboardType="number-pad"
              value={odometer}
              onChangeText={(text) => setOdometer(sanitizeMoneyInput(text))}
              onFocus={kbOnFocus}
            />
          </View>

          <View style={styles.formSection}>
            <Text style={styles.inputLabel}>FUEL STATION / BRAND</Text>
            <TouchableOpacity
              style={styles.dropdownButton}
              onPress={() => setShowStationDropdown(!showStationDropdown)}
              activeOpacity={0.7}
            >
              <Text style={[styles.dropdownText, !station && styles.dropdownPlaceholder]}>
                {station || 'Select fuel station'}
              </Text>
              <Ionicons
                name={showStationDropdown ? 'chevron-up' : 'chevron-down'}
                size={16}
                color={colors.onSurfaceVariant}
              />
            </TouchableOpacity>
            {showStationDropdown && (
              <View style={styles.dropdownMenu}>
                {STATION_OPTIONS.map((opt) => {
                  const isSelected = station === opt;
                  return (
                    <TouchableOpacity
                      key={opt}
                      style={[styles.dropdownItem, isSelected && styles.dropdownItemActive]}
                      onPress={() => { setStation(opt); setShowStationDropdown(false); }}
                    >
                      <Text style={[styles.dropdownItemText, isSelected && styles.dropdownItemTextActive]}>
                        {opt}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}
            {station === 'Other' && (
              <TextInput
                style={[styles.textInput, { marginTop: 8 }]}
                placeholder="Enter petrol bunk name"
                placeholderTextColor={colors.onSurfaceVariant}
                value={customStation}
                onChangeText={setCustomStation}
                onFocus={kbOnFocus}
              />
            )}
          </View>

          <View style={styles.formSection}>
            <Text style={styles.inputLabel}>NOTES / FEEDBACK</Text>
            <TextInput
              style={styles.textInput}
              placeholder="e.g. Traffic was bad, Good mileage"
              placeholderTextColor={colors.onSurfaceVariant}
              value={note}
              onChangeText={setNote}
              onFocus={kbOnFocus}
            />
          </View>

          <View style={styles.formSection}>
            <Text style={styles.inputLabel}>FILL DATE</Text>
            <TouchableOpacity
              style={styles.datePickerTrigger}
              onPress={() => setCalendarVisible(true)}
              activeOpacity={0.8}
            >
              <Ionicons name="calendar-outline" size={18} color={colors.primary} />
              <Text style={styles.datePickerText}>
                {fillDate.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
              </Text>
            </TouchableOpacity>
          </View>

          {/* Payment mode — "HP Pay" is paid from the HP Pay wallet. */}
          <View style={styles.formSection}>
            <Text style={styles.inputLabel}>PAID VIA</Text>
            <View style={styles.tabRow}>
              {PAYMENT_MODES.map((m) => {
                const isSelected = paymentMode === m.id;
                return (
                  <TouchableOpacity
                    key={m.id}
                    style={[styles.tabButton, isSelected && styles.tabButtonActive]}
                    onPress={() => setPaymentMode(m.id)}
                    activeOpacity={0.7}
                  >
                    <Text style={[styles.tabText, isSelected && styles.tabTextActive]}>{m.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            {paymentMode === 'hp_pay' && (
              <Text style={styles.hintText}>
                The HP Pay wallet balance follows this fill.
              </Text>
            )}
          </View>

          {/* Dynamic Summary Card */}
          <View style={styles.summaryCard}>
            <Text style={styles.summaryLabel}>Total Amount</Text>
            <Text style={styles.summaryValue}>{calculatedTotal()}</Text>
          </View>

          {/* Action Buttons */}
          <View style={styles.buttonContainer}>
            <TouchableOpacity
              style={styles.submitButton}
              onPress={handleSubmit}
              activeOpacity={0.8}
            >
              <Text style={styles.submitButtonText}>Save Changes</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.cancelButton}
              onPress={() => navigation.goBack()}
            >
              <Text style={styles.cancelButtonText}>Cancel</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.deleteButton}
              onPress={() => {
                Alert.alert(
                  'Delete Fuel Fill',
                  'Are you sure you want to delete this fuel log? This action cannot be undone.',
                  [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Delete',
                      style: 'destructive',
                      onPress: () => {
                        deleteFuelFill(fill.id, user?.id);
                        navigation.goBack();
                      },
                    },
                  ],
                );
              }}
              activeOpacity={0.8}
            >
              <Ionicons name="trash-outline" size={18} color={colors.error} style={{ marginRight: 8 }} />
              <Text style={styles.deleteButtonText}>Delete Fuel Fill</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
      <CalendarPicker
        visible={calendarVisible}
        selected={fillDate}
        onSelect={setFillDate}
        onClose={() => setCalendarVisible(false)}
      />
    </SafeAreaView>
  );
}
