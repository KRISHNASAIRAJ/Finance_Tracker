import { Route, Routes } from 'react-router-dom'
import { AppShell } from './components/layout/AppShell'
import { ProtectedRoute, PublicOnlyRoute } from './components/layout/ProtectedRoute'
import { ToastHost } from './components/ui/Toast'
import { ForgotPasswordPage, LoginPage, SignupPage } from './pages/auth/AuthPages'

import { HomePage } from './pages/HomePage'
import { NotFoundPage } from './pages/NotFoundPage'
import { ThankYouPage } from './pages/ThankYouPage'
import { PrivacyPage } from './pages/legal/PrivacyPage'
import { TermsPage } from './pages/legal/TermsPage'
import { ContactPage } from './pages/legal/ContactPage'

// Finance
import { FinanceHomePage } from './pages/finance/FinanceHomePage'
import { AllTransactionsPage } from './pages/finance/AllTransactionsPage'
import { AddExpensePage, EditTransactionPage } from './pages/finance/TransactionFormPages'
import { BankAccountsPage } from './pages/finance/BankAccountsPage'
import { CreditCardsPage, CreditCardDetailPage } from './pages/finance/CreditCardsPage'
import { LentBorrowedPage } from './pages/finance/LentBorrowedPage'
import { FixedExpensesPage } from './pages/finance/FixedExpensesPage'
import { RecurringExpensesPage } from './pages/finance/RecurringExpensesPage'
import { MonthlySpendPage } from './pages/finance/MonthlySpendPage'
import { FinanceReportsPage } from './pages/finance/FinanceReportsPage'
import { PayzappWalletPage } from './pages/finance/PayzappWalletPage'
import { BalanceSummaryPage } from './pages/finance/BalanceSummaryPage'
import { CardAssistantPage, CardChatPage } from './pages/finance/CardAssistantPages'

// Garage
import { GarageDashboardPage } from './pages/garage/GarageDashboardPage'
import { FuelFillsPage, FuelFillFormPage } from './pages/garage/FuelFillsPage'
import { MaintenancePage, MaintenanceFormPage } from './pages/garage/MaintenancePage'
import { VehicleSpendPage } from './pages/garage/VehicleSpendPage'
import { GarageReportsPage } from './pages/garage/GarageReportsPage'

// Tasks
import { TasksDashboardPage } from './pages/tasks/TasksDashboardPage'
import { TaskDetailPage, TaskFormPage } from './pages/tasks/TaskPages'

// Wealth
import { WealthDashboardPage } from './pages/wealth/WealthDashboardPage'
import { HoldingsListPage, HoldingFormPage } from './pages/wealth/HoldingsPages'
import { GoalsPage, GoalFormPage } from './pages/wealth/GoalsPages'
import { LoansPage } from './pages/wealth/LoansPage'
import { PortfolioHistoryPage } from './pages/wealth/PortfolioHistoryPage'
import { AllocationDetailPage } from './pages/wealth/AllocationDetailPage'
import { AIRecommendationsPage } from './pages/wealth/AIRecommendationsPage'
import { IposPage } from './pages/wealth/IposPage'

// Personal / More
import { MoreMenuPage } from './pages/personal/MoreMenuPage'
import { CombinedReportPage } from './pages/personal/CombinedReportPage'
import { DailyReportPage } from './pages/personal/DailyReportPage'
import { NotesPage } from './pages/personal/NotesPage'
import { GoalsTrackerPage } from './pages/personal/GoalsTrackerPage'
import { RecipesPage } from './pages/personal/RecipesPage'
import { DietViewerPage } from './pages/personal/DietViewerPage'
import { OffersPage } from './pages/personal/OffersPage'

// Meals
import { MealLoggerPage } from './pages/meals/MealLoggerPage'
import { MealChatPage } from './pages/meals/MealChatPage'
import { MealAISuggestionsPage } from './pages/meals/MealAISuggestionsPage'
import { WeightTrackerPage } from './pages/meals/WeightTrackerPage'
import { MealPlannerPage } from './pages/meals/MealPlannerPage'

// Sleep
import { SleepTrackerPage } from './pages/sleep/SleepTrackerPage'
import { SleepHistoryPage } from './pages/sleep/SleepHistoryPage'

// Habits
import { HabitsPage } from './pages/habits/HabitsPage'

// New parity pages (mobile features added after the first web mirror)
import { AssistantPage } from './pages/assistant/AssistantPage'
import { NotificationsPage } from './pages/personal/NotificationsPage'
import { BuyListPage, GroceryListPage } from './pages/personal/ListsPage'
import { RoutineEssentialsPage } from './pages/personal/RoutineEssentialsPage'
import { PeoplePage } from './pages/personal/PeoplePage'
import { MedicationsPage } from './pages/personal/MedicationsPage'
import { OccipitalCarePage } from './pages/personal/OccipitalCarePage'
import { CashFlowForecastPage, WeeklyReviewPage } from './pages/finance/ForecastReviewPages'
import { ExpenseConfirmationPage } from './pages/finance/ExpenseConfirmationPage'

// Career
import { CareerTrackerPage, CareerEventFormPage } from './pages/career/CareerPages'
import { CareerGoalsPage } from './pages/career/CareerGoalsPage'

// Diary
import { WeeklyDiaryPage } from './pages/diary/WeeklyDiaryPage'

// System
import { CookieBanner } from './components/CookieBanner'

export default function App() {
  return (
    <>
      <Routes>
        {/* Public auth */}
        <Route element={<PublicOnlyRoute />}>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/signup" element={<SignupPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        </Route>

        {/* Public legal / marketing */}
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route path="/terms" element={<TermsPage />} />
        <Route path="/contact" element={<ContactPage />} />
        <Route path="/thank-you" element={<ThankYouPage />} />

        {/* Protected app */}
        <Route element={<ProtectedRoute />}>
          <Route element={<AppShell />}>
            <Route path="/" element={<HomePage />} />

            {/* Finance */}
            <Route path="/finance" element={<FinanceHomePage />} />
            <Route path="/finance/transactions" element={<AllTransactionsPage />} />
            <Route path="/finance/transactions/new" element={<AddExpensePage />} />
            <Route path="/finance/transactions/:id/edit" element={<EditTransactionPage />} />
            <Route path="/finance/accounts" element={<BankAccountsPage />} />
            <Route path="/finance/cards" element={<CreditCardsPage />} />
            <Route path="/finance/cards/:id" element={<CreditCardDetailPage />} />
            <Route path="/finance/cards/:id/chat" element={<CardChatPage />} />
            <Route path="/finance/cards/assistant" element={<CardAssistantPage />} />
            <Route path="/finance/lent" element={<LentBorrowedPage />} />
            <Route path="/finance/fixed" element={<FixedExpensesPage />} />
            <Route path="/finance/recurring" element={<RecurringExpensesPage />} />
            <Route path="/finance/monthly" element={<MonthlySpendPage />} />
            <Route path="/finance/reports" element={<FinanceReportsPage />} />
            <Route path="/finance/payzapp" element={<PayzappWalletPage />} />
            <Route path="/finance/balance" element={<BalanceSummaryPage />} />
            <Route path="/finance/transactions/:id/confirmation" element={<ExpenseConfirmationPage />} />
            <Route path="/finance/cashflow" element={<CashFlowForecastPage />} />
            <Route path="/finance/weekly-review" element={<WeeklyReviewPage />} />

            {/* Garage */}
            <Route path="/garage" element={<GarageDashboardPage />} />
            <Route path="/garage/fuel" element={<FuelFillsPage />} />
            <Route path="/garage/fuel/new" element={<FuelFillFormPage />} />
            <Route path="/garage/fuel/:id/edit" element={<FuelFillFormPage />} />
            <Route path="/garage/maintenance" element={<MaintenancePage />} />
            <Route path="/garage/maintenance/new" element={<MaintenanceFormPage />} />
            <Route path="/garage/maintenance/:id/edit" element={<MaintenanceFormPage />} />
            <Route path="/garage/vehicle/:name" element={<VehicleSpendPage />} />
            <Route path="/garage/reports" element={<GarageReportsPage />} />

            {/* Tasks */}
            <Route path="/tasks" element={<TasksDashboardPage />} />
            <Route path="/tasks/new" element={<TaskFormPage />} />
            <Route path="/tasks/:id" element={<TaskDetailPage />} />
            <Route path="/tasks/:id/edit" element={<TaskFormPage />} />

            {/* Wealth */}
            <Route path="/wealth" element={<WealthDashboardPage />} />
            <Route path="/wealth/holdings" element={<HoldingsListPage />} />
            <Route path="/wealth/holdings/new" element={<HoldingFormPage />} />
            <Route path="/wealth/holdings/:id/edit" element={<HoldingFormPage />} />
            <Route path="/wealth/goals" element={<GoalsPage />} />
            <Route path="/wealth/goals/new" element={<GoalFormPage />} />
            <Route path="/wealth/goals/:id/edit" element={<GoalFormPage />} />
            <Route path="/wealth/loans" element={<LoansPage />} />
            <Route path="/wealth/history" element={<PortfolioHistoryPage />} />
            <Route path="/wealth/allocation/:cat" element={<AllocationDetailPage />} />
            <Route path="/wealth/ai" element={<AIRecommendationsPage />} />
            <Route path="/wealth/ipos" element={<IposPage />} />

            {/* Personal */}
            <Route path="/more" element={<MoreMenuPage />} />
            <Route path="/more/report" element={<CombinedReportPage />} />
            <Route path="/more/daily-report" element={<DailyReportPage />} />
            <Route path="/more/notes" element={<NotesPage />} />
            <Route path="/more/goals" element={<GoalsTrackerPage />} />
            <Route path="/more/recipes" element={<RecipesPage />} />
            <Route path="/more/diet" element={<DietViewerPage />} />
            <Route path="/more/offers" element={<OffersPage />} />

            {/* Meals */}
            <Route path="/meals" element={<MealLoggerPage />} />
            <Route path="/meals/chat" element={<MealChatPage />} />
            <Route path="/meals/ai" element={<MealAISuggestionsPage />} />
            <Route path="/meals/weight" element={<WeightTrackerPage />} />
            <Route path="/meals/planner" element={<MealPlannerPage />} />

            {/* Sleep */}
            <Route path="/sleep" element={<SleepTrackerPage />} />
            <Route path="/sleep/history" element={<SleepHistoryPage />} />

            {/* Habits */}
            <Route path="/habits" element={<HabitsPage />} />

            {/* Career */}
            <Route path="/career" element={<CareerTrackerPage />} />
            <Route path="/career/goals" element={<CareerGoalsPage />} />
            <Route path="/career/new" element={<CareerEventFormPage />} />
            <Route path="/career/:id/edit" element={<CareerEventFormPage />} />

            {/* Diary */}
            <Route path="/diary" element={<WeeklyDiaryPage />} />

            {/* Assistant + inbox + personal parity */}
            <Route path="/assistant" element={<AssistantPage />} />
            <Route path="/notifications" element={<NotificationsPage />} />
            <Route path="/more/buy-list" element={<BuyListPage />} />
            <Route path="/more/grocery-list" element={<GroceryListPage />} />
            <Route path="/more/essentials" element={<RoutineEssentialsPage />} />
            <Route path="/more/people" element={<PeoplePage />} />
            <Route path="/more/medications" element={<MedicationsPage />} />
            <Route path="/more/occipital-care" element={<OccipitalCarePage />} />
          </Route>
        </Route>

        <Route path="*" element={<NotFoundPage />} />
      </Routes>
      <CookieBanner />
      <ToastHost />
    </>
  )
}