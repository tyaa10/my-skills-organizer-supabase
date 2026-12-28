import { beforeEach, afterEach, vi } from 'vitest'

let consoleSpies = []

beforeEach(() => {
  // Store actions log a lot in normal operation; keep Vitest output readable.
  consoleSpies = [
    vi.spyOn(console, 'log').mockImplementation(() => {}),
    vi.spyOn(console, 'error').mockImplementation(() => {}),
    vi.spyOn(console, 'warn').mockImplementation(() => {})
  ]
})

afterEach(() => {
  consoleSpies.forEach(spy => spy.mockRestore())
  consoleSpies = []
})
