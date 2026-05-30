#!/usr/bin/env node
/**
 * generate-password.mjs
 *
 * Usage: node scripts/generate-password.mjs <password>
 *
 * Outputs the SHA-256 hash of the given password.
 * Copy the hash into .env as WEDDING_PASSWORD_HASH.
 */

const password = process.argv[2]

if (!password) {
  console.error('Usage: node scripts/generate-password.mjs <password>')
  process.exit(1)
}

const hash = await crypto.subtle.digest(
  'SHA-256',
  new TextEncoder().encode(password),
)

const hex = Array.from(new Uint8Array(hash))
  .map((b) => b.toString(16).padStart(2, '0'))
  .join('')

console.log(hex)
