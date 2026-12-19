export const MAIN_SECTIONS = ['live', 'library', 'playlists', 'upload', 'local']
const globalSections = new Set(['live', 'library', 'playlists', 'upload', 'mine', 'profile', 'history'])

export function dashboardSection(value, shared = false) {
  return globalSections.has(value) || (shared && value === 'shared') ? value : shared ? 'shared' : 'live'
}

export function sectionLocation(section) {
  if (section === 'local') return '/local'
  if (section === 'transactions') return '/transactions'
  return `/dashboard?tab=${dashboardSection(section)}`
}
