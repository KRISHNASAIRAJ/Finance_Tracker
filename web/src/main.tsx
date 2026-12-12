import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider, keepPreviousData } from '@tanstack/react-query'
import { AuthProvider } from './hooks/useAuth'
import { applyThemeMode, getStoredThemeMode } from './lib/theme'
import App from './App'
import './index.css'

// Apply the persisted appearance before first render (dark = default).
applyThemeMode(getStoredThemeMode())

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      retry: 1,
      refetchOnWindowFocus: true,
      // Keep the previous page's data on screen while a key change (user,
      // filter, route param) refetches — without this the page blanks to
      // its loading skeleton and pops back (visible flicker on refetch).
      placeholderData: keepPreviousData,
    },
  },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <App />
        </AuthProvider>
      </QueryClientProvider>
    </BrowserRouter>
  </StrictMode>
)