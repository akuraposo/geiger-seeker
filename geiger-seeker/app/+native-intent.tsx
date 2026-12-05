export function redirectSystemPath({ path }: { path: string; initial?: boolean }): string {
  const normalized = (path || '').trim().toLowerCase()
  if (
    normalized.startsWith('solana:') ||
    normalized.includes('/scan') ||
    normalized.startsWith('scan?') ||
    normalized.includes('mint=')
  ) {
    return '/'
  }
  return path
}
