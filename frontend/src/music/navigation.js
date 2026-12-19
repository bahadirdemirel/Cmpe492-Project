export const MAIN_SECTIONS = ['live', 'library', 'playlists', 'upload', 'local']
const globalSections = new Set(['live', 'library', 'playlists', 'upload', 'mine', 'profile', 'history'])

export function dashboardSection(value, shared = false) {
  return globalSections.has(value) || (shared && value === 'shared') ? value : shared ? 'shared' : 'live'
}

/** Sections with their own address (still rendered by the dashboard): /local… and /transactions. */
export function routeSection(pathname) {
  if (pathname === '/local' || pathname.startsWith('/local/')) return 'local'
  if (pathname === '/transactions') return 'transactions'
  return null
}

export function sectionLocation(section) {
  if (section === 'local') return '/local'
  if (section === 'transactions') return '/transactions'
  return `/dashboard?tab=${dashboardSection(section)}`
}
