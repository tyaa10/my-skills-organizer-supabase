const fs = require('fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '..', '..')

function parseEnvFile (content) {
  const result = {}
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const idx = line.indexOf('=')
    if (idx === -1) continue
    const key = line.slice(0, idx).trim()
    let value = line.slice(idx + 1).trim()
    if ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1)
    }
    result[key] = value
  }
  return result
}

// Files are fallbacks; real process env (CI secrets, shell overrides) wins.
function loadEnv () {
  const env = {}
  for (const rel of ['.env', path.join('tests', '.env.test')]) {
    const full = path.join(ROOT, rel)
    if (fs.existsSync(full)) {
      Object.assign(env, parseEnvFile(fs.readFileSync(full, 'utf8')))
    }
  }
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined) env[key] = value
  }
  return env
}

module.exports = { ROOT, parseEnvFile, loadEnv }
