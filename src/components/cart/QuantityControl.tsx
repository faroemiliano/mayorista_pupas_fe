import { useState } from 'react'

type Props = {
  value: number
  max: number
  onChange: (value: number) => void
  compact?: boolean
}

export function QuantityControl({ value, max, onChange, compact = false }: Props) {
  const [empty, setEmpty] = useState(false)

  function update(next: number) {
    setEmpty(false)
    if (max < 1) return
    const quantity = Math.min(Math.max(next, 1), max)
    if (quantity !== value) onChange(quantity)
  }

  return (
    <div className={`quantity-control ${compact ? 'compact' : ''}`}>
      <button
        type="button"
        onClick={() => update(value - 1)}
        disabled={value <= 1 || max < 1}
        aria-label="Disminuir cantidad"
      >−</button>
      <input
        type="text"
        inputMode="numeric"
        role="spinbutton"
        aria-valuemin={1}
        aria-valuemax={max}
        aria-valuenow={value}
        disabled={max < 1}
        value={empty ? '' : value}
        onChange={event => {
          const input = event.currentTarget
          const raw = input.value
          // Rechazar el ingreso completo para que «1,5» nunca se convierta en 15.
          const inserted = (event.nativeEvent as InputEvent).data
          const appending = inserted && raw.length > inserted.length
          if (/\D/.test(raw) || (input.validity.customError && appending)) {
            input.setCustomValidity('Ingresá una cantidad entera, sin coma ni punto.')
            input.reportValidity()
            return
          }
          input.setCustomValidity('')
          if (!raw) setEmpty(true)
          else update(Number(raw))
        }}
        onKeyDown={event => {
          if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
            event.preventDefault()
            event.currentTarget.setCustomValidity('')
            update(value + (event.key === 'ArrowUp' ? 1 : -1))
          }
        }}
        onBlur={event => {
          event.currentTarget.setCustomValidity('')
          setEmpty(false)
        }}
        aria-label="Cantidad"
      />
      <button
        type="button"
        onClick={() => update(value + 1)}
        disabled={value >= max}
        aria-label="Aumentar cantidad"
      >+</button>
    </div>
  )
}
