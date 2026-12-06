import { forwardRef, useId } from 'react'
import { cn } from '../../lib/utils'

/**
 * Form fields — OxygenOS tokens: raised surface #1B1B20, hairline border
 * #26262C, focus ring in violet (primary) at 40%. Dark only: native
 * date/time/select popovers inherit `color-scheme: dark` from index.css.
 */
const inputCls =
  'h-11 w-full rounded-2xl border border-line-soft bg-raised px-3.5 text-sm text-[#F2F2F4] placeholder:text-[#55555C] focus:border-[#9B8CFF]/60 focus:outline-none focus:ring-2 focus:ring-[#9B8CFF]/25 transition-colors'
const labelCls = 'block text-[11px] font-medium uppercase tracking-[1.2px] text-[#8E8E96]'

export const Input = forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement> & { label?: string; hint?: string }
>(function Input({ label, hint, className, id, ...rest }, ref) {
  const autoId = useId()
  const inputId = id ?? autoId
  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={inputId} className={labelCls}>
          {label}
        </label>
      )}
      <input ref={ref} id={inputId} className={cn(inputCls, className)} {...rest} />
      {hint && <p className="text-[11px] text-[#6E6E76]">{hint}</p>}
    </div>
  )
})

export const Textarea = forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement> & { label?: string }
>(function Textarea({ label, className, id, ...rest }, ref) {
  const autoId = useId()
  const inputId = id ?? autoId
  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={inputId} className={labelCls}>
          {label}
        </label>
      )}
      <textarea
        ref={ref}
        id={inputId}
        className={cn(
          'min-h-[90px] w-full rounded-2xl border border-line-soft bg-raised px-3.5 py-2.5 text-sm text-[#F2F2F4] placeholder:text-[#55555C] focus:border-[#9B8CFF]/60 focus:outline-none focus:ring-2 focus:ring-[#9B8CFF]/25 transition-colors',
          className
        )}
        {...rest}
      />
    </div>
  )
})

export const Select = forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement> & { label?: string; options: Array<{ value: string; label: string }> }
>(function Select({ label, options, className, id, ...rest }, ref) {
  const autoId = useId()
  const inputId = id ?? autoId
  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={inputId} className={labelCls}>
          {label}
        </label>
      )}
      <select ref={ref} id={inputId} className={cn(inputCls, className)} {...rest}>
        {options.map((o) => (
          <option key={o.value} value={o.value} className="bg-[#1B1B20] text-[#F2F2F4]">
            {o.label}
          </option>
        ))}
      </select>
    </div>
  )
})

export const Field = {
  Input,
  Textarea,
  Select,
}
