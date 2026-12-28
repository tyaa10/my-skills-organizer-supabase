export function flattenEntries (obj, prefix = '') {
  return Object.entries(obj).flatMap(([key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return flattenEntries(value, path)
    }
    return [[path, value]]
  })
}

export function flattenKeys (obj, prefix = '') {
  return flattenEntries(obj, prefix).map(([path]) => path)
}

export function lookupMessage (messages, key) {
  return key.split('.').reduce((acc, part) => {
    if (acc && typeof acc === 'object') return acc[part]
    return undefined
  }, messages)
}

// Minimal stand-in for VueI18n's $t: resolves dotted keys and {name} params.
export function makeT (messages) {
  return (key, params) => {
    let message = lookupMessage(messages, key)
    if (typeof message !== 'string') return key
    if (params) {
      Object.entries(params).forEach(([name, value]) => {
        message = message.replace(new RegExp(`\\{${name}\\}`, 'g'), String(value))
      })
    }
    return message
  }
}
