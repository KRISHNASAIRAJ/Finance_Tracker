import { Moon, Sun } from 'lucide-react'
import { cn } from '../../lib/utils'
import { useThemeMode } from '../../lib/theme'

/**
 * ThemeToggle — the Appearance switch (More page + sidebar footer).
 * ON = light (the guanmo widget design); OFF = the original dark design.
 * Web flips instantly via CSS variables (see lib/theme.ts).
 */
export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const [mode, setMode] = useThemeMode()
  const light = mode === 'light'
  return (
    <button
      type="button"
      role="switch"
      aria-checked={light}
      aria-label="Light mode"
      onClick={() => setMode(light ? 'dark' : 'light')}
      className={cn(
        'flex items-center gap-3 text-left',
        compact ? '' : 'w-full'
      )}
    >
      <span
        className={cn(
          'relative h-6 w-11 shrink-0 rounded-full transition-colors duration-300',
          light ? 'bg-signal' : 'bg-track'
        )}
      >
        <span
          className={cn(
            'absolute top-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-white shadow transition-all duration-300',
            light ? 'left-[22px]' : 'left-0.5'
          )}
        >
          {light ? (
            <Sun className="h-3 w-3 text-signal" strokeWidth={2.4} />
          ) : (
            <Moon className="h-3 w-3 text-text-dim" strokeWidth={2.4} />
          )}
        </span>
      </span>
      {!compact && (
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium text-text">Light mode</span>
          <span className="block text-xs text-text-dim">
            {light ? 'New widget design' : 'Original dark design'}
          </span>
        </span>
      )}
    </button>
  )
}
