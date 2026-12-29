import { useEffect, useId, useRef, useState, type FormEvent, type InputHTMLAttributes, type ReactNode } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import type { Failed } from '../../data/session.ts'
import './signin.css'

interface Props extends InputHTMLAttributes<HTMLInputElement> { label: string; name: string; error?: string | false; hint?: ReactNode; password?: boolean }

/** A labelled field. What is wrong with it is said under it, and tied to it for a screen reader. */
export function Field({ label, error, hint, password, ...input }: Props) {
  const id = useId(), [shown, setShown] = useState(false)
  const Shape = shown ? EyeOff : Eye, toggle = `${shown ? 'Hide' : 'Show'} ${label.toLowerCase()}`
  return (
    <div className="si-f">
      <label htmlFor={id}>{label}</label>
      <span className="si-box">
        <input id={id} className="gi" type={password && !shown ? 'password' : 'text'} autoCapitalize="none" autoCorrect="off" spellCheck={false}
          aria-invalid={error !== undefined && error !== false ? true : undefined} aria-describedby={[error && `${id}-e`, hint && `${id}-h`].filter(Boolean).join(' ') || undefined} {...input} />
        {password && <button type="button" className="si-show" aria-label={toggle} title={toggle} aria-controls={id} onClick={() => setShown(s => !s)}><Shape size="1.8rem" strokeWidth={1.6} strokeLinecap="square" strokeLinejoin="miter" aria-hidden /></button>}
      </span>
      {error && <p id={`${id}-e`} className="si-err" role="alert">{error}</p>}
      {hint && <p id={`${id}-h`} className="si-hint">{hint}</p>}
    </div>
  )
}

/** A form that sends once at a time, however often it's pressed, and puts you on the field that was wrong.
 *  run gets the fields by name, and gives back what went wrong, or nothing. */
export function useForm(run: (values: Record<string, string>) => Promise<Failed | void>) {
  const [failed, setFailed] = useState<Failed | null>(null)
  const [busy, setBusy] = useState(false)
  const sending = useRef(false), form = useRef<HTMLFormElement>(null)
  useEffect(() => {
    if (!failed) return
    const at = form.current?.elements.namedItem(failed.field ?? '')
    if (at instanceof HTMLInputElement) { at.focus(); at.select() }
  }, [failed])
  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (sending.current) return
    sending.current = true; setBusy(true); setFailed(null)
    const values = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>
    const bad = await run(values)
    sending.current = false; setBusy(false); setFailed(bad || null)
  }
  /** What to say under this field. */
  const error = (name: string) => (failed?.field === name ? failed.text : undefined)
  return { form, onSubmit, busy, failed, setFailed, error }
}
