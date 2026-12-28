import { useEffect, useState } from 'react'
import { apiDelete } from '../api/client'

const key = 'pupas-meta-consent-v2'
type Choice = 'yes' | 'no'

function readChoice() {
  try {
    const value = localStorage.getItem(key)
    if (value === 'yes' || value === 'no') return value
    // Conservar el rechazo previo. La aceptación anterior solo cubría visitas.
    return localStorage.getItem('pupas-meta-consent-v1') === 'no' ? 'no' : null
  } catch { return null }
}

export function orderAttribution() {
  if (readChoice() !== 'yes') return undefined
  try {
    const cookies = document.cookie.split(';').map(value => value.trim())
    const read = (name: string) => cookies.find(pair => pair.startsWith(name + '='))?.slice(name.length + 1)
    const fbp = read('_fbp')
    const fbc = read('_fbc')
    if (fbp || fbc) return { consentimiento: 'v2', ruta: location.pathname, fbp, fbc }
  } catch { /* El pedido sigue aunque el navegador bloquee las cookies. */ }
  return undefined
}

export function useMetaConsent() {
  const [notice, setNotice] = useState('')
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
    setNotice('')
    let loggedIn = false
    try {
      localStorage.setItem(key, value)
      loggedIn = Boolean(localStorage.getItem('pupas-auth-token'))
    } catch {
      setNotice('No pudimos guardar tu preferencia en este dispositivo.')
    }
    if (value === 'no' && loggedIn) {
      void apiDelete('/api/pedidos/atribucion-meta').catch(() => {
        setNotice('Se desactivó el seguimiento en este navegador. Para retirar los envíos pendientes de tu cuenta, volvé a rechazar cuando tengas conexión.')
      })
    }
  }
  return { choice, choose, notice }
}

export type MetaConsent = ReturnType<typeof useMetaConsent>
