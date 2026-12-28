import { useEffect, useState } from 'react'

const key = 'pupas-meta-consent-v1'
type Choice = 'yes' | 'no'

function readChoice() {
  try {
    const value = localStorage.getItem(key)
    return value === 'yes' || value === 'no' ? value : null
  } catch { return null }
}

export function useMetaConsent() {
  const [choice, setChoice] = useState<Choice | null>(readChoice)
  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key === key || event.key === null) setChoice(readChoice())
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])

  function choose(value: Choice) {
    setChoice(value)
    try { localStorage.setItem(key, value) } catch { /* Solo en esta pantalla. */ }
  }
  return { choice, choose }
}

export type MetaConsent = ReturnType<typeof useMetaConsent>
