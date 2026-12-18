/**
 * BankAccountsScreen — every bank account and wallet.
 *
 * Restyled to the Meridian v2 reference: the liquid-balance headline with a
 * banks/wallets split, an accounts list with a per-account minimum-balance
 * bar and the wallet list.
 */
import React from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TextInput,
  TouchableOpacity,
} from 'react-native';
import { Modal } from '../../../shared/components/KeyboardModal';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';

import { mc, mr } from '../../../shared/theme/meridian';
import {
  Card,
  Label,
  PressScale,
  Rise,
  Screen,
  StackedShareBar,
} from '../../../shared/components/meridian';
import BankLogo, { WalletLogo } from '../../../shared/components/BankLogo';
import WalletBalanceEditor from '../components/WalletBalanceEditor';
import { useFinanceStore, getMinBalanceForAccount } from '../store';
import { useAuth } from '../../../services/AuthProvider';
import { styles } from './BankAccountsScreen.styles';
import { sanitizeMoneyInput } from '../../../shared/moneyInput';

function isBelowMinBalance(acc: any): boolean {
  const minLimit = getMinBalanceForAccount(acc.title);
  return minLimit > 0 && acc.amount < minLimit;
}

export default function BankAccountsScreen() {
  const navigation = useNavigation();
  const { user } = useAuth();
  const {
    accounts,
    wallets,
    transactions,
    getTotalBalance,
    getWalletTotal,
    editAccountBalance,
    seedWallets,
    addWallet,
    setWalletAmount,
  } = useFinanceStore();

  const [modalVisible, setModalVisible] = React.useState(false);
  const [selectedAcc, setSelectedAcc] = React.useState<any>(null);
  const [editValue, setEditValue] = React.useState('');
  const [quickValue, setQuickValue] = React.useState('');
  const [editingWallet, setEditingWallet] = React.useState<any>(null);
  const [addWalletVisible, setAddWalletVisible] = React.useState(false);
  const [newWalletName, setNewWalletName] = React.useState('');

  React.useEffect(() => {
    seedWallets(user?.id);
  }, [seedWallets, user?.id]);

  const totalBalance = getTotalBalance();
  const walletTotal = getWalletTotal();
  const accountsTotal = totalBalance - walletTotal;

  // Wallets ordered by how much they currently hold (highest first).
  const sortedWallets = [...(wallets || [])].sort(
    (a: any, b: any) => (b.amount ?? 0) - (a.amount ?? 0)
  );

  // This month's Payzapp wallet loads — the same filter the Payzapp screen
  // uses, so the card always matches the history there.
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const monthLoads = (transactions || []).filter(
    (tx: any) =>
      tx.type === 'expense' &&
      (tx.category === 'Wallet Loads' ||
        tx.category === 'Wallet Load' ||
        tx.notes?.toLowerCase().includes('wallet load') ||
        tx.notes?.toLowerCase().includes('payzapp')) &&
      new Date(tx.date) >= monthStart
  );
  const monthLoadTotal = monthLoads.reduce((s: number, t: any) => s + t.amount, 0);

  const formatCurrency = (paise: number) => {
    return `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
  };

  const handleEditClick = (acc: any) => {
    setSelectedAcc(acc);
    setEditValue((acc.amount / 100).toString());
    setQuickValue('');
    setModalVisible(true);
  };

  const applyQuickAmount = (mode: 'plus' | 'minus') => {
    const quick = parseFloat(quickValue);
    if (isNaN(quick) || quick <= 0) return;
    const current = parseFloat(editValue) || 0;
    const next = mode === 'plus' ? current + quick : Math.max(0, current - quick);
    setEditValue(String(Math.round(next * 100) / 100));
    // One-shot delta — clear the quick-amount field after applying it.
    setQuickValue('');
  };

  const handleSave = () => {
    if (!selectedAcc) return;
    const rawVal = parseFloat(editValue);
    if (!isNaN(rawVal) && rawVal >= 0) {
      editAccountBalance(selectedAcc.id, Math.round(rawVal * 100), user?.id);
    }
    setModalVisible(false);
  };

  const saveWalletAmount = (amountPaise: number) => {
    if (editingWallet) {
      setWalletAmount(editingWallet.id, amountPaise, user?.id);
    }
    setEditingWallet(null);
  };

  return (
    <Screen bottomInset={40}>
      {/* Header */}
      <Rise index={0}>
        <View style={styles.appBar}>
          <PressScale accessibilityRole="button" accessibilityLabel="Go back" onPress={() => navigation.goBack()} scale={0.9} style={styles.iconButton}>
            <Ionicons name="arrow-back" size={19} color={mc.text} />
          </PressScale>
          <Text style={styles.logoText}>Bank accounts</Text>
          <View style={styles.appBarSpacer} />
        </View>
      </Rise>

      {/* Liquid balance */}
      <Rise index={1}>
        <Card style={styles.summaryCard}>
          <Label>LIQUID BALANCE</Label>
          <Text style={styles.summaryValue}>{formatCurrency(totalBalance)}</Text>
          <StackedShareBar
            segments={[
              { key: 'banks', value: accountsTotal, color: mc.sky },
              { key: 'wallets', value: walletTotal, color: mc.mint },
            ]}
            height={12}
            style={styles.summaryBar}
          />
          <View style={styles.summaryBreakdown}>
            <View style={styles.summaryChip}>
              <View style={[styles.summaryDot, { backgroundColor: mc.sky }]} />
              <Text style={styles.summaryChipLabel}>Banks</Text>
              <Text style={styles.summaryChipValue}>{formatCurrency(accountsTotal)}</Text>
            </View>
            <View style={styles.summaryChip}>
              <View style={[styles.summaryDot, { backgroundColor: mc.mint }]} />
              <Text style={styles.summaryChipLabel}>Wallets</Text>
              <Text style={styles.summaryChipValue}>{formatCurrency(walletTotal)}</Text>
            </View>
          </View>
        </Card>
      </Rise>

      {/* Accounts */}
      <Rise index={2}>
        <Label style={styles.sectionTitle}>ACCOUNTS</Label>
        <Card pad={false}>
          {accounts.length === 0 ? (
            <View style={styles.emptyState}>
              <Text style={styles.emptyText}>No accounts yet.</Text>
            </View>
          ) : (
            accounts.map((acc: any, idx: number) => {
              const minLimit = getMinBalanceForAccount(acc.title);
              const isBelowMin = minLimit > 0 && acc.amount < minLimit;
              const deficit = minLimit - acc.amount;
              // The bar shows how far the balance is above its own minimum.
              const barPct =
                minLimit > 0 ? Math.min(1, acc.amount / minLimit) : 0;

              return (
                <PressScale
                  key={acc.id}
                  onPress={() => handleEditClick(acc)}
                  scale={0.99}
                  style={[styles.accountRow, idx > 0 && styles.accountDivider]}
                >
                  <BankLogo title={acc.title} size={40} />
                  <View style={styles.accountMain}>
                    <Text style={styles.accountTitle} numberOfLines={1}>
                      {acc.title}
                    </Text>
                    {minLimit > 0 ? (
                      <>
                        <View style={styles.minBar}>
                          <View
                            style={[
                              styles.minBarFill,
                              {
                                width: `${Math.max(3, barPct * 100)}%`,
                                backgroundColor: isBelowMin ? mc.redSoft : mc.sky,
                              },
                            ]}
                          />
                        </View>
                        {isBelowMin ? (
                          <Text style={[styles.minLabel, { color: mc.redSoft }]}>
                            {formatCurrency(deficit)} below minimum
                          </Text>
                        ) : null}
                      </>
                    ) : (
                      <Text style={styles.minLabel}>Tap to edit balance</Text>
                    )}
                  </View>
                  <Text style={styles.accountAmount}>{formatCurrency(acc.amount)}</Text>
                </PressScale>
              );
            })
          )}
        </Card>
        {accounts.some(isBelowMinBalance) ? (
          <View style={styles.warningContainer}>
            <Ionicons name="warning" size={14} color={mc.redSoft} />
            <Text style={styles.warningText}>
              {accounts
                .filter(isBelowMinBalance)
                .map(
                  (acc: any) =>
                    `${acc.title} is ${formatCurrency(
                      getMinBalanceForAccount(acc.title) - acc.amount
                    )} below its minimum`
                )
                .join(' · ')}
            </Text>
          </View>
        ) : null}
      </Rise>

      {/* Wallets */}
      <Rise index={3}>
        <Label style={styles.sectionTitle}>WALLETS</Label>
        <Card pad={false}>
          {(wallets || []).length === 0 ? (
            <View style={styles.emptyState}>
              <Text style={styles.emptyText}>No wallets yet.</Text>
            </View>
          ) : (
            sortedWallets.map((w: any, idx: number) => (
              <PressScale
                key={w.id}
                onPress={() => setEditingWallet({ id: w.id, name: w.name, amount: w.amount })}
                scale={0.99}
                style={[styles.accountRow, idx > 0 && styles.accountDivider]}
              >
                <WalletLogo id={w.id} name={w.name} size={40} />
                <View style={styles.accountMain}>
                  <Text
                    style={[
                      styles.accountTitle,
                      w.amount === 0 && { color: mc.textDim },
                    ]}
                    numberOfLines={1}
                  >
                    {w.name}
                  </Text>
                  <Text style={styles.minLabel}>Wallet balance</Text>
                </View>
                <Text
                  style={[
                    styles.accountAmount,
                    w.amount === 0 && { color: mc.textDim },
                  ]}
                >
                  {formatCurrency(w.amount)}
                </Text>
              </PressScale>
            ))
          )}
          <PressScale
            onPress={() => {
              setNewWalletName('');
              setAddWalletVisible(true);
            }}
            scale={0.99}
            style={[styles.accountRow, (wallets || []).length > 0 && styles.accountDivider]}
            accessibilityLabel="Add wallet"
          >
            <Ionicons name="add-circle-outline" size={24} color={mc.mint} />
            <Text style={[styles.accountTitle, { flex: 1, marginLeft: 12 }]}>Add wallet</Text>
          </PressScale>
        </Card>
      </Rise>

      {/* Payzapp wallet loads — moved here from the Finance screen */}
      <Rise index={4}>
        <Label style={styles.sectionTitle}>PAYZAPP WALLET LOADS</Label>
        <Card pad={false}>
          <PressScale
            onPress={() => navigation.navigate('PayzappWallet' as never)}
            scale={0.99}
            style={styles.accountRow}
            accessibilityRole="button"
            accessibilityLabel="Open Payzapp wallet loads"
          >
            <WalletLogo id="payzapp" name="PayZapp" size={40} />
            <View style={styles.accountMain}>
              <Text style={styles.accountTitle}>PayZapp wallet loads</Text>
              <Text style={styles.minLabel}>
                {monthLoads.length} load{monthLoads.length === 1 ? '' : 's'} this month
              </Text>
            </View>
            <Text style={styles.accountAmount}>{formatCurrency(monthLoadTotal)}</Text>
            <Ionicons name="chevron-forward" size={16} color={mc.textFaint} />
          </PressScale>
        </Card>
      </Rise>

      {/* Edit Balance Modal */}
      <Modal
        visible={modalVisible}
        transparent
        animationType="none"
        onRequestClose={() => setModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Edit bank balance</Text>
            {selectedAcc ? <Text style={styles.modalSubtitle}>{selectedAcc.title}</Text> : null}

            <View style={styles.inputWrapper}>
              <Text style={styles.inputPrefix}>₹</Text>
              <TextInput
                style={styles.textInput}
                keyboardType="decimal-pad"
                  maxLength={12}
                value={editValue}
                onChangeText={(t) => setEditValue(sanitizeMoneyInput(t))}
                autoFocus
              />
            </View>

            <View style={styles.quickMathGroup}>
              <Text style={styles.quickMathLabel}>QUICK AMOUNT (₹)</Text>
              <TextInput
                style={styles.quickMathInput}
                value={quickValue}
                onChangeText={(t) => setQuickValue(sanitizeMoneyInput(t))}
                keyboardType="decimal-pad"
                  maxLength={12}
                placeholder="Enter amount to add/subtract"
                placeholderTextColor={mc.textFaint}
              />
              <View style={styles.quickMathRow}>
                <PressScale onPress={() => applyQuickAmount('plus')} scale={0.92} style={styles.quickMathBtn}>
                  <Text style={[styles.quickMathBtnText, { color: mc.mint }]}>+</Text>
                </PressScale>
                <PressScale onPress={() => applyQuickAmount('minus')} scale={0.92} style={styles.quickMathBtn}>
                  <Text style={[styles.quickMathBtnText, { color: mc.redSoft }]}>−</Text>
                </PressScale>
              </View>
            </View>

            <View style={styles.modalButtons}>
              <PressScale onPress={() => setModalVisible(false)} scale={0.96}>
                <Text style={styles.modalBtnTextCancel}>Cancel</Text>
              </PressScale>
              <PressScale onPress={handleSave} scale={0.96}>
                <Text style={styles.modalBtnTextSave}>Save</Text>
              </PressScale>
            </View>
          </View>
        </View>
      </Modal>

      {/* Add wallet modal */}
      <Modal
        visible={addWalletVisible}
        transparent
        animationType="none"
        onRequestClose={() => setAddWalletVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Add wallet</Text>
            <View style={styles.inputWrapper}>
              <TextInput
                style={styles.textInput}
                value={newWalletName}
                onChangeText={setNewWalletName}
                placeholder="Wallet name"
                placeholderTextColor={mc.textFaint}
                autoFocus
                maxLength={30}
              />
            </View>
            <View style={styles.modalButtons}>
              <PressScale onPress={() => setAddWalletVisible(false)} scale={0.96}>
                <Text style={styles.modalBtnTextCancel}>Cancel</Text>
              </PressScale>
              <PressScale
                onPress={() => {
                  if (newWalletName.trim()) addWallet(newWalletName, user?.id);
                  setAddWalletVisible(false);
                }}
                scale={0.96}
              >
                <Text style={styles.modalBtnTextSave}>Add</Text>
              </PressScale>
            </View>
          </View>
        </View>
      </Modal>

      {/* Wallet balance editor (shared with the Balance Summary) */}
      <WalletBalanceEditor
        visible={!!editingWallet}
        name={editingWallet?.name ?? ''}
        amount={editingWallet?.amount ?? 0}
        onSave={saveWalletAmount}
        onClose={() => setEditingWallet(null)}
      />
    </Screen>
  );
}
