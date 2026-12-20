import { useEffect, useRef, type ReactNode } from 'react'

/** Native modal dialog: focus trap, Escape and backdrop handled by the browser. */
export function Modal({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    if (open && dialog && !dialog.open) dialog.showModal()
    if (!open && dialog?.open) dialog.close()
  }, [open])
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-label={title}
      className="m-auto w-[min(540px,calc(100vw-24px))] rounded-xl border border-line bg-surface p-0 text-ink shadow-2xl"
    >
      {open && (
        <div className="grid gap-4 p-5">
          <h2 className="text-xl font-semibold">{title}</h2>
          {children}
        </div>
      )}
    </dialog>
  )
}

export const fieldClass = 'w-full rounded-lg border border-line bg-raised px-3 py-2 text-[15px] text-ink'
export const labelClass = 'grid gap-1 text-sm font-semibold'
export const errorClass = 'text-sm font-normal text-bad'
export const buttonClass = 'inline-flex min-h-10 shrink-0 items-center whitespace-nowrap justify-center gap-2 rounded-lg border border-line bg-raised px-3.5 text-sm font-semibold text-ink hover:border-accent disabled:cursor-not-allowed disabled:opacity-50'
export const primaryClass = 'inline-flex min-h-10 shrink-0 items-center whitespace-nowrap justify-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-accent-ink hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50'
export const dangerClass = 'inline-flex min-h-10 shrink-0 items-center whitespace-nowrap justify-center gap-2 rounded-lg border border-bad px-3.5 text-sm font-semibold text-bad hover:bg-bad hover:text-bg disabled:opacity-50'
