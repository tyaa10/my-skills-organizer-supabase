import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

function fixturePath (name) {
  return resolve(process.cwd(), 'tests/fixtures', name)
}

export function readFixtureRaw (name) {
  return readFileSync(fixturePath(name), 'utf8')
}

export function loadFixtureJson (name) {
  return JSON.parse(readFixtureRaw(name))
}
