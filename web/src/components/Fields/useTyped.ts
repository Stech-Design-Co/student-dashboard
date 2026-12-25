import { useRef, useState, type ChangeEvent, type InputHTMLAttributes, type MouseEvent } from 'react'
import { RAW, unread } from './parse.ts'

export type FieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> & { value: string; onChange: (v: string) => void }

/** A field you type in: what you type stays as typed until you leave it, then it is shown the app's way. */
export function useTyped(value: string, onChange: (v: string) => void, parse: (t: string) => string | null, format: (v: string) => string) {
  const [typed, setTyped] = useState<string | null>(null)
  const fresh = useRef(false)
  return {
    /** Forget what was typed: something was picked instead. */
    settle: () => setTyped(null),
    input: {
      value: typed ?? (unread(value) ? value.slice(1) : value && format(value)),
      onChange: (e: ChangeEvent<HTMLInputElement>) => { const t = e.target.value; setTyped(t); onChange(t.trim() ? parse(t) ?? RAW + t : '') },
      onBlur: () => setTyped(null),
      // Arriving selects it all, so typing replaces it.
      onFocus: (e: { currentTarget: HTMLInputElement }) => { fresh.current = true; e.currentTarget.select() },
      onMouseUp: (e: MouseEvent) => { if (fresh.current) e.preventDefault(); fresh.current = false },
      autoComplete: 'off', spellCheck: false,
    },
  }
}
