const reservedSuffixes = ['.test', '.example', '.invalid', '.localhost']
const reservedDomains = new Set(['localhost', 'example.com', 'example.net', 'example.org'])

export function isReservedEmailDomain(email) {
  if (typeof email !== 'string') return false

  const atIndex = email.lastIndexOf('@')
  if (atIndex < 1) return false

  const domain = email.slice(atIndex + 1).toLowerCase().replace(/\.$/, '')
  return reservedDomains.has(domain)
    || reservedSuffixes.some((suffix) => domain.endsWith(suffix))
    || [...reservedDomains].some((reserved) => reserved !== 'localhost' && domain.endsWith(`.${reserved}`))
}

export function validateAccountEmail(email) {
  if (typeof email !== 'string' || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    return 'Enter a valid email address.'
  }
  if (isReservedEmailDomain(email.trim())) return 'Use a non-reserved email domain for your account.'
  return null
}
