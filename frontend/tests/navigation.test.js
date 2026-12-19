import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dashboardSection, sectionLocation } from '../src/music/navigation.js'

test('navigation from local rooms opens the requested global section instead of resetting to live', () => {
  for (const name of ['library', 'playlists', 'upload', 'mine', 'profile', 'history']) {
    const url = new URL(sectionLocation(name), 'https://jukebox.example')
    assert.equal(dashboardSection(url.searchParams.get('tab')), name)
  }
  assert.equal(sectionLocation('local'), '/local')
  assert.equal(sectionLocation('transactions'), '/transactions')
})
test('unknown global sections fall back safely and shared playlists keep their own default', () => {
  assert.equal(dashboardSection('local'), 'live')
  assert.equal(dashboardSection('unknown'), 'live')
  assert.equal(dashboardSection(null, true), 'shared')
  assert.equal(dashboardSection('shared'), 'live')
  assert.equal(dashboardSection('shared', true), 'shared')
})
