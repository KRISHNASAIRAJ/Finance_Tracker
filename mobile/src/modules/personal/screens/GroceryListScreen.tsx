/**
 * GroceryListScreen — Grocery list: name, quantity, price, optional reminder
 * date, link, notes, and a completed tick. Reminders are scheduled locally
 * via notificationService for items that have a date.
 */

import React, { useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  SafeAreaView,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Modal,
  KeyboardAvoidingView,
  Platform,
  StatusBar,
  Linking,
  Alert,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';

import { colors } from '../../../shared/theme/colors'
import { IS_LIGHT } from '../../../shared/theme/themeMode';
import { usePersonalStore, GroceryItem } from '../store';
import { useAuth } from '../../../services/AuthProvider';
import CalendarPicker from '../../../shared/components/CalendarPicker';
import { styles } from './GroceryListScreen.styles';

function fmtPrice(paise: number): string {
  if (!paise) return '';
  return (paise / 100).toString();
}

export default function GroceryListScreen() {
  const navigation = useNavigation();
  const { groceryItems, addGroceryItem, updateGroceryItem, deleteGroceryItem, toggleGroceryItem } = usePersonalStore();
  const { user } = useAuth();

  const [modalVisible, setModalVisible] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [quantity, setQuantity] = useState('');
  const [price, setPrice] = useState('');
  const [itemDate, setItemDate] = useState<string | null>(null);
  const [link, setLink] = useState('');
  const [notes, setNotes] = useState('');
  const [calendarVisible, setCalendarVisible] = useState(false);

  const pending = groceryItems.filter((i) => !i.completed);
  const done = groceryItems.filter((i) => i.completed);
  const totalPaise = pending.reduce((s, i) => s + (i.price || 0), 0);

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setQuantity('');
    setPrice('');
    setItemDate(null);
    setLink('');
    setNotes('');
  };

  const openEdit = (item: GroceryItem) => {
    setEditingId(item.id);
    setName(item.name);
    setQuantity(item.quantity || '');
    setPrice(fmtPrice(item.price));
    setItemDate(item.itemDate);
    setLink(item.link || '');
    setNotes(item.notes || '');
    setModalVisible(true);
  };

  const handleSave = () => {
    if (!name.trim()) {
      Alert.alert('Missing name', 'Please enter the item name.');
      return;
    }
    const pricePaise = price.trim() ? Math.round(parseFloat(price) * 100) || 0 : 0;
    const fields = {
      name: name.trim(),
      quantity: quantity.trim(),
      price: pricePaise,
      itemDate,
      link: link.trim(),
      notes: notes.trim(),
    };
    if (editingId) {
      updateGroceryItem(editingId, fields, user?.id);
    } else {
      addGroceryItem(fields, user?.id);
    }
    resetForm();
    setModalVisible(false);
  };

  const openLink = async (url: string) => {
    try {
      const normalized = /^https?:\/\//i.test(url) ? url : `https://${url}`;
      await Linking.openURL(normalized);
    } catch {
      Alert.alert('Cannot open link', url);
    }
  };

  const renderItem = (item: GroceryItem) => (
    <View key={item.id} style={[styles.itemCard, item.completed && styles.itemCardDone]}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={item.completed ? 'Mark not bought' : 'Mark bought'} style={styles.tickBtn} onPress={() => toggleGroceryItem(item.id, user?.id)}>
        <Ionicons
          name={item.completed ? 'checkmark-circle' : 'ellipse-outline'}
          size={24}
          color={item.completed ? colors.success : colors.outline}
        />
      </TouchableOpacity>
      <TouchableOpacity style={styles.itemMain} activeOpacity={0.8} onPress={() => openEdit(item)}>
        <Text style={[styles.itemName, item.completed && styles.itemNameDone]}>{item.name}</Text>
        <View style={styles.metaRow}>
          {item.quantity ? (
            <View style={styles.metaBadge}>
              <Ionicons name="scale-outline" size={11} color={colors.primary} />
              <Text style={styles.metaText}>{item.quantity}</Text>
            </View>
          ) : null}
          {item.price > 0 && (
            <Text style={styles.metaPrice}>
              {'\u20B9'}{(item.price / 100).toLocaleString('en-IN')}
            </Text>
          )}
          {item.itemDate && (
            <View style={styles.metaBadge}>
              <Ionicons name="calendar-outline" size={11} color={colors.primary} />
              <Text style={styles.metaText}>
                {new Date(item.itemDate + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
              </Text>
            </View>
          )}
          {item.link ? (
            <TouchableOpacity style={styles.metaBadge} onPress={() => openLink(item.link)}>
              <Ionicons name="link-outline" size={11} color={colors.primary} />
              <Text style={[styles.metaText, { textDecorationLine: 'underline' }]}>Link</Text>
            </TouchableOpacity>
          ) : null}
        </View>
        {item.notes ? <Text style={styles.itemNotes}>{item.notes}</Text> : null}
      </TouchableOpacity>
      <View style={styles.itemActions}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Delete item"
          onPress={() => {
            deleteGroceryItem(item.id, user?.id);
          }}
          style={{ padding: 4 }}
        >
          <Ionicons name="trash-outline" size={16} color={colors.error} />
        </TouchableOpacity>
      </View>
    </View>
  );

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle={IS_LIGHT ? "dark-content" : "light-content"} backgroundColor={colors.background} />
      {/* AppBar */}
      <View style={styles.appBar}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" style={styles.iconButton} onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={24} color={colors.primary} />
        </TouchableOpacity>
        <Text style={styles.logoText}>Grocery List</Text>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Add item"
          style={styles.fabSmall}
          onPress={() => {
            resetForm();
            setModalVisible(true);
          }}
        >
          <Ionicons name="add" size={22} color={colors.onPrimary} />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {groceryItems.length === 0 && (
          <View style={styles.emptyState}>
            <Ionicons name="basket-outline" size={48} color={colors.outline} />
            <Text style={styles.emptyText}>Grocery list is empty</Text>
            <Text style={styles.emptySubtext}>Tap + to add items with quantity and price</Text>
          </View>
        )}

        {pending.length > 0 && totalPaise > 0 && (
          <View style={styles.totalCard}>
            <Text style={styles.totalLabel}>ESTIMATED TOTAL ({pending.length} items)</Text>
            <Text style={styles.totalValue}>
              {'\u20B9'}{(totalPaise / 100).toLocaleString('en-IN')}
            </Text>
          </View>
        )}

        {pending.length > 0 && (
          <Text style={styles.sectionLabel}>TO BUY ({pending.length})</Text>
        )}
        {pending.map(renderItem)}

        {done.length > 0 && (
          <Text style={[styles.sectionLabel, { marginTop: 16 }]}>COMPLETED ({done.length})</Text>
        )}
        {done.map(renderItem)}
      </ScrollView>

      {/* Add/Edit Modal */}
      <Modal visible={modalVisible} transparent animationType="slide" onRequestClose={() => setModalVisible(false)}>
        <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <Text style={styles.modalTitle}>{editingId ? 'Edit Item' : 'Add Grocery Item'}</Text>

            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>NAME</Text>
              <TextInput
                style={styles.textInput}
                placeholder="e.g. Basmati rice"
                placeholderTextColor={colors.outline}
                value={name}
                onChangeText={setName}
                autoFocus
              />
            </View>

            <View style={styles.row}>
              <View style={[styles.inputGroup, { flex: 1 }]}>
                <Text style={styles.inputLabel}>QUANTITY</Text>
                <TextInput
                  style={styles.textInput}
                  placeholder="e.g. 2 kg"
                  placeholderTextColor={colors.outline}
                  value={quantity}
                  onChangeText={setQuantity}
                />
              </View>
              <View style={[styles.inputGroup, { flex: 1 }]}>
                <Text style={styles.inputLabel}>PRICE (OPTIONAL)</Text>
                <TextInput
                  style={styles.textInput}
                  placeholder="e.g. 320"
                  placeholderTextColor={colors.outline}
                  value={price}
                  onChangeText={setPrice}
                  keyboardType="decimal-pad"
                />
              </View>
            </View>

            <View style={styles.row}>
              <View style={[styles.inputGroup, { flex: 1 }]}>
                <Text style={styles.inputLabel}>DATE (OPTIONAL)</Text>
                <TouchableOpacity style={styles.dateTrigger} onPress={() => setCalendarVisible(true)}>
                  <Ionicons name="calendar-outline" size={15} color={colors.primary} />
                  <Text style={styles.dateTriggerText} numberOfLines={1}>
                    {itemDate
                      ? new Date(itemDate + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: '2-digit' })
                      : 'Remind me'}
                  </Text>
                </TouchableOpacity>
              </View>
              <View style={[styles.inputGroup, { flex: 1 }]}>
                <Text style={styles.inputLabel}>LINK (OPTIONAL)</Text>
                <TextInput
                  style={styles.textInput}
                  placeholder="https://..."
                  placeholderTextColor={colors.outline}
                  value={link}
                  onChangeText={setLink}
                  autoCapitalize="none"
                  keyboardType="url"
                />
              </View>
            </View>

            {itemDate && (
              <TouchableOpacity style={styles.clearDate} onPress={() => setItemDate(null)}>
                <Ionicons name="close-circle" size={16} color={colors.error} />
                <Text style={styles.clearDateText}>Clear reminder date</Text>
              </TouchableOpacity>
            )}

            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>NOTES (OPTIONAL)</Text>
              <TextInput
                style={[styles.textInput, styles.notesInput]}
                placeholder="Brand, aisle, substitution..."
                placeholderTextColor={colors.outline}
                value={notes}
                onChangeText={setNotes}
                multiline
                textAlignVertical="top"
              />
            </View>

            <View style={styles.buttonRow}>
              <TouchableOpacity
                style={styles.submitButton}
                onPress={handleSave}
                activeOpacity={0.8}
              >
                <Text style={styles.submitButtonText}>{editingId ? 'Update' : 'Add Item'}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.cancelButton}
                onPress={() => {
                  resetForm();
                  setModalVisible(false);
                }}
              >
                <Text style={styles.cancelButtonText}>Cancel</Text>
              </TouchableOpacity>
            </View>
            </ScrollView>
          </View>
        </View>
        </KeyboardAvoidingView>

        <CalendarPicker
          visible={calendarVisible}
          selected={itemDate ? new Date(itemDate + 'T00:00:00') : new Date()}
          onSelect={(d: Date) => {
            setItemDate(
              new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().split('T')[0]
            );
            setCalendarVisible(false);
          }}
          onClose={() => setCalendarVisible(false)}
        />
      </Modal>
    </SafeAreaView>
  );
}
