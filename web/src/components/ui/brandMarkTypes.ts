export type Size = 'sm' | 'md' | 'lg'

export const SIZE_CLS: Record<Size, string> = {
  sm: 'h-8 w-8 rounded-[10px]',
  md: 'h-10 w-10 rounded-tile',
  lg: 'h-12 w-12 rounded-tile',
}

export interface BrandStyle {
  label: string
  bg: string
  fg: string
  /** Render the brand's actual symbol/shape instead of the wordmark text. */
  symbol?: 'sbi' | 'amazon' | 'hp' | 'icici' | 'hdfc' | 'hsbc' | 'axis' | 'bob' | 'phonepe' | 'bigbasket'
  /** Path of a bundled logo image (shipped with the app, never hotlinked). */
  image?: string
}
