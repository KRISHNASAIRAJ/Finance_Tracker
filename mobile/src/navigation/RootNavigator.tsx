/**
 * RootNavigator — Root React Navigation setup: bottom tab navigator and all stack screens.
 */
import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { getFocusedRouteNameFromRoute, NavigatorScreenParams } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';

import { colors } from '../shared/theme/colors';
import { mc } from '../shared/theme/meridian';
import { IS_LIGHT } from '../shared/theme/themeMode';
import useReducedMotion from '../shared/components/meridian/useReducedMotion';
import { GarageSyncInitializer } from '../modules/garage/hooks/useGarageSync';
import { useSmsCaptureSync } from '../modules/finance/hooks/useSmsCaptureSync';
import AppSyncInitializer from '../services/AppSyncInitializer';

import NotificationsScreen from '../modules/personal/screens/NotificationsScreen';

// Screens
import FinanceHomeScreen from '../modules/finance/screens/FinanceHomeScreen';
import AddExpenseScreen from '../modules/finance/screens/AddExpenseScreen';
import EditTransactionScreen from '../modules/finance/screens/EditTransactionScreen';
import BankAccountsScreen from '../modules/finance/screens/BankAccountsScreen';
import RecurringExpensesScreen from '../modules/finance/screens/RecurringExpensesScreen';
import LentBorrowedScreen from '../modules/finance/screens/LentBorrowedScreen';
import ExpenseConfirmationScreen from '../modules/finance/screens/ExpenseConfirmationScreen';
import TransactionAttributionScreen from '../modules/finance/screens/TransactionAttributionScreen';
import MonthlySpendScreen from '../modules/finance/screens/MonthlySpendScreen';
import FixedExpensesScreen from '../modules/finance/screens/FixedExpensesScreen';
import CategoryBudgetsScreen from '../modules/finance/screens/CategoryBudgetsScreen';
import FinanceReportsScreen from '../modules/finance/screens/FinanceReportsScreen';
import AllTransactionsScreen from '../modules/finance/screens/AllTransactionsScreen';
import CreditCardsScreen from '../modules/finance/screens/CreditCardsScreen';
import BalanceSummaryScreen from '../modules/finance/screens/BalanceSummaryScreen';
import CreditCardDetailScreen from '../modules/finance/screens/CreditCardDetailScreen';
import CardAssistantScreen from '../modules/finance/screens/CardAssistantScreen';
import CardSmsInboxScreen from '../modules/finance/screens/CardSmsInboxScreen';
import SmsHistoryScreen from '../modules/finance/screens/SmsHistoryScreen';
import PayzappWalletScreen from '../modules/finance/screens/PayzappWalletScreen';
import CashFlowForecastScreen from '../modules/finance/screens/CashFlowForecastScreen';
import WeeklyReviewScreen from '../modules/finance/screens/WeeklyReviewScreen';
import CardChatScreen from '../modules/finance/screens/CardChatScreen';

import GarageDashboardScreen from '../modules/garage/screens/GarageDashboardScreen';
import AddFuelFillScreen from '../modules/garage/screens/AddFuelFillScreen';
import EditFuelFillScreen from '../modules/garage/screens/EditFuelFillScreen';
import AllFuelFillsScreen from '../modules/garage/screens/AllFuelFillsScreen';
import VehicleSpendScreen from '../modules/garage/screens/VehicleSpendScreen';
import VehicleReportsScreen from '../modules/garage/screens/VehicleReportsScreen';
import MonthlyFuelSpendScreen from '../modules/garage/screens/MonthlyFuelSpendScreen';
import AddMaintenanceScreen from '../modules/garage/screens/AddMaintenanceScreen';
import AllMaintenanceScreen from '../modules/garage/screens/AllMaintenanceScreen';

import TasksDashboardScreen from '../modules/tasks/screens/TasksDashboardScreen';
import TaskDetailScreen from '../modules/tasks/screens/TaskDetailScreen';
import AddEditTaskScreen from '../modules/tasks/screens/AddEditTaskScreen';
import WeekPlanningScreen from '../modules/tasks/screens/WeekPlanningScreen';

import InvestmentsDashboardScreen from '../modules/equity/screens/InvestmentsDashboardScreen';
import PortfolioHistoryScreen from '../modules/equity/screens/PortfolioHistoryScreen';
import SnapshotDatesScreen from '../modules/equity/screens/SnapshotDatesScreen';
import AIRecommendationsScreen from '../modules/equity/screens/AIRecommendationsScreen';
import AddEditHoldingScreen from '../modules/equity/screens/AddEditHoldingScreen';
import AddEditGoalScreen from '../modules/equity/screens/AddEditGoalScreen';
import HoldingsListScreen from '../modules/equity/screens/HoldingsListScreen';
import HoldingDetailScreen from '../modules/equity/screens/HoldingDetailScreen';
import WatchlistScreen from '../modules/equity/screens/WatchlistScreen';
import AllocationDetailScreen from '../modules/equity/screens/AllocationDetailScreen';
import LoansManagerScreen from '../modules/equity/screens/LoansManagerScreen';
import IpoTrackerScreen from '../modules/ipos/screens/IpoTrackerScreen';

import MoreMenuScreen from '../modules/personal/screens/MoreMenuScreen';
import PersonalNotesScreen from '../modules/personal/screens/PersonalNotesScreen';
import NotesListScreen from '../modules/notes/screens/NotesListScreen';
import NotesGalleryScreen from '../modules/notes/screens/NotesGalleryScreen';
import NotesFoldersScreen from '../modules/notes/screens/NotesFoldersScreen';
import NotesEditorScreen from '../modules/notes/screens/NotesEditorScreen';
import CombinedReportScreen from '../modules/personal/screens/CombinedReportScreen';
import GoalsTrackerScreen from '../modules/personal/screens/GoalsTrackerScreen';
import RecipesLibraryScreen from '../modules/personal/screens/RecipesLibraryScreen';
import DailyReportScreen from '../modules/personal/screens/DailyReportScreen';
import BuyListScreen from '../modules/personal/screens/BuyListScreen';
import GroceryListScreen from '../modules/personal/screens/GroceryListScreen';
import RoutineEssentialsScreen from '../modules/personal/screens/RoutineEssentialsScreen';
import AssistantScreen from '../modules/assistant/screens/AssistantScreen';
import OffersScreen from '../modules/offers/screens/OffersScreen';
import PillReminderScreen from '../modules/medications/screens/PillReminderScreen';
import PeopleScreen from '../modules/people/screens/PeopleScreen';
import CareerTrackerScreen from '../modules/career/screens/CareerTrackerScreen';
import AddCareerEventScreen from '../modules/career/screens/AddCareerEventScreen';
import MealLoggerScreen from '../modules/meals/screens/MealLoggerScreen';
import MealAISuggestionsScreen from '../modules/meals/screens/MealAISuggestionsScreen';
import MealAIConfirmScreen from '../modules/meals/screens/MealAIConfirmScreen';
import MealEditScreen from '../modules/meals/screens/MealEditScreen';
import QuickMealsScreen from '../modules/meals/screens/QuickMealsScreen';
import MealChatScreen from '../modules/meals/screens/MealChatScreen';
import WeightTrackerScreen from '../modules/meals/screens/WeightTrackerScreen';
import DietViewerScreen from '../modules/meals/screens/DietViewerScreen';
import MealPlannerScreen from '../modules/meals/screens/MealPlannerScreen';
import WeeklyDiaryScreen from '../modules/diary/screens/WeeklyDiaryScreen';
import SleepDashboardScreen from '../modules/sleep/screens/SleepDashboardScreen';
import SleepHistoryScreen from '../modules/sleep/screens/SleepHistoryScreen';
import MainHomeScreen from '../modules/home/screens/MainHomeScreen';
import HabitTrackerScreen from '../modules/habits/screens/HabitTrackerScreen';
import CareerGoalsScreen from '../modules/habits/screens/CareerGoalsScreen';
import OccipitalCareScreen from '../modules/occipitalCare/screens/OccipitalCareScreen';

// Stack Parameter Lists
export type FinanceStackParamList = {
  FinanceHome: undefined;
  AddExpense: undefined;
  EditTransaction: { transactionId: string };
  BankAccounts: undefined;
  RecurringExpenses: undefined;
  LentBorrowed: {
    prefillAmountPaise?: number;
    prefillNote?: string;
    /** Captured SMS to dismiss once the new entry is saved. */
    smsEntryId?: string;
  } | undefined;
  ExpenseConfirmation: { transactionId: string };
  TransactionAttribution: { transactionId: string; prefillPerson?: string };
  MonthlySpend: undefined;
  FixedExpenses: undefined;
  CategoryBudgets: undefined;
  FinanceReports: undefined;
  AllTransactions: undefined;
  CreditCards: undefined;
  BalanceSummary: undefined;
  CreditCardDetail: { cardId: string };
  CardAssistant: undefined;
  CardSmsInbox: { entryId?: string } | undefined;
  SmsHistory: undefined;
  PayzappWallet: undefined;
  CardChat: { documentId?: string; documentName?: string } | undefined;
  CashFlowForecast: undefined;
  WeeklyReview: undefined;
};

export type GarageStackParamList = {
  GarageDashboard: undefined;
  /**
   * `amountPaise`/`smsId`/`station` prefill the form from an HP Pay SMS
   * review; saving marks that inbox entry as logged.
   */
  AddFuelFill:
    | { amountPaise?: number; smsId?: string; station?: string }
    | undefined;
  EditFuelFill: { fillId: string };
  AllFuelFills: undefined;
  VehicleSpend: undefined;
  VehicleReports: undefined;
  MonthlyFuelSpend: { vehicle: string };
  AddMaintenance: { maintenanceId?: string } | undefined;
  AllMaintenance: undefined;
};

export type TasksStackParamList = {
  TasksDashboard: undefined;
  TaskDetail: { taskId: string };
  AddEditTask: { taskId?: string };
  WeekPlanning: undefined;
};

export type InvestmentsStackParamList = {
  InvestmentsDashboard: undefined;
  PortfolioHistory: undefined;
  SnapshotDates: undefined;
  AIRecommendations: undefined;
  HoldingsList: { tab?: 'equity' | 'mf' } | undefined;
  Watchlist: undefined;
  HoldingDetail: { holdingId: string };
  AddEditHolding: { holdingId?: string } | undefined;
  AddEditGoal: { goalId?: string } | undefined;
  AllocationDetail: undefined;
  LoansManager: undefined;
  IpoTracker: undefined;
};

export type MoreStackParamList = {
  MoreMenu: undefined;
  CombinedReport: undefined;
  PersonalNotes: undefined;
  NotesV2List: { folder?: string } | undefined;
  NotesV2Gallery: undefined;
  NotesV2Folders: undefined;
  NotesV2Editor: { noteId: string };
  GoalsTracker: undefined;
  RecipesLibrary: undefined;
  DailyReport: undefined;
  BuyList: undefined;
  GroceryList: undefined;
  RoutineEssentials: { essentialId?: string } | undefined;
  Offers: undefined;
  PillReminder: undefined;
  People: undefined;
  CareerTracker: undefined;
  AddCareerEvent: { eventId?: string } | undefined;
  MealLogger: undefined;
  MealAISuggestions: undefined;
  MealAIConfirm: { imageBase64?: string; textDescription?: string; mealType?: string; date?: string } | undefined;
  MealEdit: { entryId?: string; date?: string; mealType?: string } | undefined;
  QuickMeals: { date?: string } | undefined;
  MealChat: { date?: string } | undefined;
  WeightTracker: undefined;
  DietViewer: undefined;
  MealPlanner: undefined;
  WeeklyDiary: undefined;
  SleepTracker: undefined;
  SleepHistory: undefined;
  HabitTracker: undefined;
  CareerGoals: undefined;
  OccipitalCare: undefined;
};

export type RootTabParamList = {
  HomeTab: NavigatorScreenParams<HomeStackParamList> | undefined;
  FinanceTab: NavigatorScreenParams<FinanceStackParamList> | undefined;
  GarageTab: NavigatorScreenParams<GarageStackParamList> | undefined;
  TasksTab: NavigatorScreenParams<TasksStackParamList> | undefined;
  InvestmentsTab: NavigatorScreenParams<InvestmentsStackParamList> | undefined;
};

export type HomeStackParamList = {
  MainHome: undefined;
  HabitTracker: undefined;
  // Opened from the Home sleep card / drawer / sleep notifications /
  // assistant so Back returns to Home instead of the More menu. The same
  // screens are ALSO registered in the MoreStack (entered from the More
  // menu) — a screen name may exist in two stacks; navigation picks the
  // stack it is dispatched from.
  SleepTracker: undefined;
  SleepHistory: undefined;
};

export type RootStackParamList = {
  MainTabs: NavigatorScreenParams<RootTabParamList> | undefined;
  Notifications: undefined;
  Assistant: undefined;
  MoreStack: NavigatorScreenParams<MoreStackParamList> | undefined;
};

const FinanceStack = createNativeStackNavigator<FinanceStackParamList>();
const GarageStack = createNativeStackNavigator<GarageStackParamList>();
const TasksStack = createNativeStackNavigator<TasksStackParamList>();
const InvestmentsStack = createNativeStackNavigator<InvestmentsStackParamList>();
const MoreStack = createNativeStackNavigator<MoreStackParamList>();
const HomeStack = createNativeStackNavigator<HomeStackParamList>();
const Tab = createBottomTabNavigator<RootTabParamList>();
const RootStack = createNativeStackNavigator<RootStackParamList>();

const stackScreenOptions = {
  headerShown: false,
  animation: 'slide_from_right' as const,
  contentStyle: { backgroundColor: colors.background },
};

const modalScreenOptions = {
  headerShown: false,
  animation: 'slide_from_bottom' as const,
  presentation: 'modal' as const,
  contentStyle: { backgroundColor: colors.background },
};

// Screens that keep the floating tab bar visible. Every other screen renders full-screen
// (AI assistants, forms, reports, detail screens) so the tab bar never overlaps them.
const TAB_BAR_SCREENS = new Set([
  'MainHome',
  'FinanceHome',
  'GarageDashboard',
  'TasksDashboard',
  'InvestmentsDashboard',
]);

function HomeStackNavigator() {
  return (
    <HomeStack.Navigator screenOptions={stackScreenOptions}>
      <HomeStack.Screen name="MainHome" component={MainHomeScreen} />
      {/* Opened from the Home cards: pushed on the Home stack so Back
          returns to Home instead of the More menu. */}
      <HomeStack.Screen name="HabitTracker" component={HabitTrackerScreen} />
      <HomeStack.Screen name="SleepTracker" component={SleepDashboardScreen} />
      <HomeStack.Screen name="SleepHistory" component={SleepHistoryScreen} />
    </HomeStack.Navigator>
  );
}

function FinanceStackNavigator() {
  return (
    <FinanceStack.Navigator screenOptions={stackScreenOptions}>
      <FinanceStack.Screen name="FinanceHome" component={FinanceHomeScreen} />
      <FinanceStack.Screen name="AddExpense" component={AddExpenseScreen} options={modalScreenOptions} />
      <FinanceStack.Screen name="EditTransaction" component={EditTransactionScreen} />
      <FinanceStack.Screen name="BankAccounts" component={BankAccountsScreen} />
      <FinanceStack.Screen name="RecurringExpenses" component={RecurringExpensesScreen} />
      <FinanceStack.Screen name="LentBorrowed" component={LentBorrowedScreen} />
      <FinanceStack.Screen name="ExpenseConfirmation" component={ExpenseConfirmationScreen} options={modalScreenOptions} />
      <FinanceStack.Screen name="TransactionAttribution" component={TransactionAttributionScreen} options={modalScreenOptions} />
      <FinanceStack.Screen name="MonthlySpend" component={MonthlySpendScreen} />
      <FinanceStack.Screen name="FixedExpenses" component={FixedExpensesScreen} />
      <FinanceStack.Screen name="CategoryBudgets" component={CategoryBudgetsScreen} />
      <FinanceStack.Screen name="FinanceReports" component={FinanceReportsScreen} />
      <FinanceStack.Screen name="AllTransactions" component={AllTransactionsScreen} />
      <FinanceStack.Screen name="CreditCards" component={CreditCardsScreen} />
      <FinanceStack.Screen name="BalanceSummary" component={BalanceSummaryScreen} />
      <FinanceStack.Screen name="CreditCardDetail" component={CreditCardDetailScreen} />
      <FinanceStack.Screen name="CardAssistant" component={CardAssistantScreen} />
      <FinanceStack.Screen name="CardSmsInbox" component={CardSmsInboxScreen} />
      <FinanceStack.Screen name="SmsHistory" component={SmsHistoryScreen} />
      <FinanceStack.Screen name="PayzappWallet" component={PayzappWalletScreen} />
      <FinanceStack.Screen name="CashFlowForecast" component={CashFlowForecastScreen} />
      <FinanceStack.Screen name="WeeklyReview" component={WeeklyReviewScreen} />
      <FinanceStack.Screen name="CardChat" component={CardChatScreen} />
    </FinanceStack.Navigator>
  );
}

function GarageStackNavigator() {
  return (
    <GarageStack.Navigator screenOptions={stackScreenOptions}>
      <GarageStack.Screen name="GarageDashboard" component={GarageDashboardScreen} />
      <GarageStack.Screen name="AddFuelFill" component={AddFuelFillScreen} />
      <GarageStack.Screen name="EditFuelFill" component={EditFuelFillScreen} />
      <GarageStack.Screen name="AllFuelFills" component={AllFuelFillsScreen} />
      <GarageStack.Screen name="VehicleSpend" component={VehicleSpendScreen} />
      <GarageStack.Screen name="VehicleReports" component={VehicleReportsScreen} />
      <GarageStack.Screen name="MonthlyFuelSpend" component={MonthlyFuelSpendScreen} />
      <GarageStack.Screen name="AddMaintenance" component={AddMaintenanceScreen} />
      <GarageStack.Screen name="AllMaintenance" component={AllMaintenanceScreen} />
    </GarageStack.Navigator>
  );
}

function TasksStackNavigator() {
  return (
    <TasksStack.Navigator screenOptions={stackScreenOptions}>
      <TasksStack.Screen name="TasksDashboard" component={TasksDashboardScreen} />
      <TasksStack.Screen name="TaskDetail" component={TaskDetailScreen} />
      <TasksStack.Screen name="AddEditTask" component={AddEditTaskScreen} />
      <TasksStack.Screen name="WeekPlanning" component={WeekPlanningScreen} />
    </TasksStack.Navigator>
  );
}

function InvestmentsStackNavigator() {
  return (
    <InvestmentsStack.Navigator screenOptions={stackScreenOptions}>
      <InvestmentsStack.Screen name="InvestmentsDashboard" component={InvestmentsDashboardScreen} />
      <InvestmentsStack.Screen name="PortfolioHistory" component={PortfolioHistoryScreen} />
      <InvestmentsStack.Screen name="SnapshotDates" component={SnapshotDatesScreen} />
      <InvestmentsStack.Screen name="AIRecommendations" component={AIRecommendationsScreen} />
      <InvestmentsStack.Screen name="AddEditHolding" component={AddEditHoldingScreen} />
      <InvestmentsStack.Screen name="AddEditGoal" component={AddEditGoalScreen} />
      <InvestmentsStack.Screen name="HoldingsList" component={HoldingsListScreen} />
      <InvestmentsStack.Screen name="HoldingDetail" component={HoldingDetailScreen} />
      <InvestmentsStack.Screen name="Watchlist" component={WatchlistScreen} />
      <InvestmentsStack.Screen name="AllocationDetail" component={AllocationDetailScreen} />
      <InvestmentsStack.Screen name="LoansManager" component={LoansManagerScreen} />
      <InvestmentsStack.Screen name="IpoTracker" component={IpoTrackerScreen} />
    </InvestmentsStack.Navigator>
  );
}

function MoreStackNavigator() {
  return (
    <MoreStack.Navigator screenOptions={stackScreenOptions}>
      <MoreStack.Screen name="MoreMenu" component={MoreMenuScreen} />
      <MoreStack.Screen name="CombinedReport" component={CombinedReportScreen} />
      <MoreStack.Screen name="PersonalNotes" component={PersonalNotesScreen} />
      <MoreStack.Screen name="NotesV2List" component={NotesListScreen} />
      <MoreStack.Screen name="NotesV2Gallery" component={NotesGalleryScreen} />
      <MoreStack.Screen name="NotesV2Folders" component={NotesFoldersScreen} />
      <MoreStack.Screen name="NotesV2Editor" component={NotesEditorScreen} />
      <MoreStack.Screen name="GoalsTracker" component={GoalsTrackerScreen} />
      <MoreStack.Screen name="RecipesLibrary" component={RecipesLibraryScreen} />
      <MoreStack.Screen name="DailyReport" component={DailyReportScreen} />
      <MoreStack.Screen name="BuyList" component={BuyListScreen} />
      <MoreStack.Screen name="GroceryList" component={GroceryListScreen} />
      <MoreStack.Screen name="RoutineEssentials" component={RoutineEssentialsScreen} />
      <MoreStack.Screen name="Offers" component={OffersScreen} />
      <MoreStack.Screen name="PillReminder" component={PillReminderScreen} />
      <MoreStack.Screen name="People" component={PeopleScreen} />
      <MoreStack.Screen name="CareerTracker" component={CareerTrackerScreen} />
      <MoreStack.Screen name="AddCareerEvent" component={AddCareerEventScreen} options={modalScreenOptions} />
      <MoreStack.Screen name="MealLogger" component={MealLoggerScreen} />
      <MoreStack.Screen name="MealAISuggestions" component={MealAISuggestionsScreen} />
      <MoreStack.Screen name="MealAIConfirm" component={MealAIConfirmScreen} />
      <MoreStack.Screen name="MealEdit" component={MealEditScreen} />
      <MoreStack.Screen name="QuickMeals" component={QuickMealsScreen} />
      <MoreStack.Screen name="MealChat" component={MealChatScreen} />
      <MoreStack.Screen name="WeightTracker" component={WeightTrackerScreen} />
      <MoreStack.Screen name="DietViewer" component={DietViewerScreen} />
      <MoreStack.Screen name="MealPlanner" component={MealPlannerScreen} />
      <MoreStack.Screen name="WeeklyDiary" component={WeeklyDiaryScreen} />
      <MoreStack.Screen name="SleepTracker" component={SleepDashboardScreen} />
      <MoreStack.Screen name="SleepHistory" component={SleepHistoryScreen} />
      <MoreStack.Screen name="HabitTracker" component={HabitTrackerScreen} />
      <MoreStack.Screen name="CareerGoals" component={CareerGoalsScreen} />
      <MoreStack.Screen name="OccipitalCare" component={OccipitalCareScreen} />
    </MoreStack.Navigator>
  );
}

function TabNavigator() {
  const reducedMotion = useReducedMotion();
  return (
    <Tab.Navigator
      screenOptions={({ route }) => {
        const focusedRouteName = getFocusedRouteNameFromRoute(route) ?? '';
        const showTabBar = focusedRouteName === '' || TAB_BAR_SCREENS.has(focusedRouteName);

        return {
          tabBarIcon: ({ color, size, focused }) => {
          let iconName: keyof typeof Ionicons.glyphMap = 'card-outline';

          if (route.name === 'HomeTab') {
            iconName = 'home-outline';
          } else if (route.name === 'FinanceTab') {
            iconName = 'wallet-outline';
          } else if (route.name === 'GarageTab') {
            iconName = 'bicycle-outline';
          } else if (route.name === 'TasksTab') {
            iconName = 'checkbox-outline';
          } else if (route.name === 'InvestmentsTab') {
            iconName = 'trending-up-outline';
          }

          return (
            <TabIcon focused={focused} iconName={iconName} color={color} />
          );
          },
          // Dark: the shipped pill (card fill, red-soft active). Light: the
          // reference's floating BLACK pill — white active icon/label,
          // orange dot (see TabIcon), warm grey inactive tint.
          tabBarActiveTintColor: IS_LIGHT ? '#FFFFFF' : mc.redSoft,
          tabBarInactiveTintColor: IS_LIGHT ? '#7A7A76' : mc.textFaint,
          tabBarStyle: showTabBar
            ? {
                position: 'absolute',
                left: 14,
                right: 14,
                bottom: 12,
                height: 66,
                paddingBottom: 6,
                paddingTop: 6,
                borderRadius: 30,
                backgroundColor: IS_LIGHT ? mc.cardBlack : mc.glassStrong,
                borderTopWidth: 0,
                borderWidth: 1,
                borderColor: mc.glassBorder,
                shadowColor: '#000000',
                shadowOffset: { width: 0, height: 6 },
                shadowOpacity: IS_LIGHT ? 0.28 : 0.35,
                shadowRadius: 16,
                elevation: 10,
              }
            : { display: 'none' },
          tabBarLabelStyle: {
            fontSize: 11,
            fontWeight: '600',
          },
          headerShown: false,
          // Tab switches glide instead of cutting. 'shift' slides the old
          // scene out and the new one in; Rise animates transforms only, so
          // the incoming screen is fully painted from the first frame (the
          // old blank-frame flicker came from a cross-fade, not the slide).
          // Snappy spring with clamped overshoot.
          animation: (reducedMotion ? 'none' : 'shift') as 'none' | 'shift',
          transitionSpec: {
            animation: 'spring' as const,
            config: {
              stiffness: 1000,
              damping: 500,
              mass: 3,
              overshootClamping: true,
              restDisplacementThreshold: 0.01,
              restSpeedThreshold: 2,
            },
          },
        };
      }}
    >
      <Tab.Screen
        name="HomeTab"
        component={HomeStackNavigator}
        options={{ tabBarLabel: 'Home' }}
      />
      <Tab.Screen
        name="FinanceTab"
        component={FinanceStackNavigator}
        options={{ tabBarLabel: 'Finance' }}
      />
      <Tab.Screen
        name="GarageTab"
        component={GarageStackNavigator}
        options={{ tabBarLabel: 'Garage' }}
      />
      <Tab.Screen
        name="TasksTab"
        component={TasksStackNavigator}
        options={{ tabBarLabel: 'Tasks' }}
      />
      <Tab.Screen
        name="InvestmentsTab"
        component={InvestmentsStackNavigator}
        options={{ tabBarLabel: 'Wealth' }}
      />
    </Tab.Navigator>
  );
}

/**
 * TabIcon — the bottom-tab glyph with a spring pop when its tab becomes
 * active (the reference reels' springy tab feedback). Mounts at the
 * resting scale so there is no pop on first layout, only on focus change.
 */
function TabIcon({
  focused,
  iconName,
  color,
}: {
  focused: boolean;
  iconName: keyof typeof Ionicons.glyphMap;
  color: string;
}) {
  const scale = useRef(new Animated.Value(1)).current;
  const mounted = useRef(false);
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    scale.setValue(focused ? 0.82 : 1);
    Animated.spring(scale, {
      toValue: focused ? 1 : 0.92,
      stiffness: 320,
      damping: 14,
      mass: 0.6,
      useNativeDriver: true,
    }).start();
  }, [focused, scale]);
  return (
    <Animated.View
      style={[
        styles.tabIcon,
        // Light: no chip — white icon + orange dot under it (reference pill).
        focused && !IS_LIGHT && { backgroundColor: mc.redDim },
        { transform: [{ scale }] },
      ]}
    >
      <Ionicons
        name={iconName}
        size={21}
        color={focused ? (IS_LIGHT ? '#FFFFFF' : mc.redSoft) : color}
      />
      {focused && IS_LIGHT ? <View style={styles.tabDot} /> : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  tabIcon: {
    width: 44,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: mc.signal,
    marginTop: 2,
  },
});

export default function RootNavigator() {
  // Bank SMS captured natively is drained into the finance store whenever
  // the app opens or returns to the foreground.
  useSmsCaptureSync();
  return (
    <>
      <GarageSyncInitializer />
      <AppSyncInitializer />
      <RootStack.Navigator
        screenOptions={{
          headerShown: false,
          // No container fade: it cross-faded MainTabs against the modal
          // screens, flashing a blank frame on return. Modals keep their
          // own slide options below.
          animation: 'none' as const,
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <RootStack.Screen name="MainTabs" component={TabNavigator} />
        <RootStack.Screen
          name="MoreStack"
          component={MoreStackNavigator}
          options={{ animation: 'slide_from_right' }}
        />
        <RootStack.Screen name="Notifications" component={NotificationsScreen} options={modalScreenOptions} />
        {/* Assistant is a root-level modal (like Notifications) so the FAB
            and drawer open it directly and Back always returns to the
            originating tab — no partial MoreStack state involved. */}
        <RootStack.Screen name="Assistant" component={AssistantScreen} options={modalScreenOptions} />
      </RootStack.Navigator>
    </>
  );
}
