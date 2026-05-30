/**
 * Authentication utilities for wedding photo upload.
 *
 * SECURITY MODEL:
 * - Password is hashed with SHA-256 server-side (never transmitted in plaintext comparison)
 * - Session tokens are HMAC-SHA256 signed cookies (httpOnly, Secure, SameSite=Strict)
 * - Rate limiting prevents brute-force attempts (in-memory, per-IP)
 * - Session validity is time-limited (default 24 hours)
 *
 * ENVIRONMENT VARIABLES:
 * - WEDDING_PASSWORD_HASH: SHA-256 hex hash of the correct password
 * - WEDDING_SESSION_SECRET: Secret key for HMAC signing session tokens
 * - WEDDING_SESSION_HOURS: Session duration in hours (default: 24)
 */

import { getRequestHeaders } from '@tanstack/react-start/server'

// ─── Configuration ───────────────────────────────────────────────────────────

const SESSION_COOKIE = 'wedding_session'
const DEFAULT_SESSION_HOURS = 24

function getPasswordHash(): string {
  const hash = process.env.WEDDING_PASSWORD_HASH
  if (!hash) throw new Error('WEDDING_PASSWORD_HASH env var not set')
  return hash.toLowerCase()
}

function getSessionSecret(): string {
  const secret = process.env.WEDDING_SESSION_SECRET
  if (!secret) throw new Error('WEDDING_SESSION_SECRET env var not set')
  return secret
}

function getSessionHours(): number {
  const hours = parseInt(process.env.WEDDING_SESSION_HOURS || '', 10)
  return Number.isFinite(hours) && hours > 0 ? hours : DEFAULT_SESSION_HOURS
}

// ─── Crypto Helpers ──────────────────────────────────────────────────────────

/** SHA-256 hash a string, return hex. */
export async function sha256(input: string): Promise<string> {
  const data = new TextEncoder().encode(input)
  const hash = await crypto.subtle.digest('SHA-256', data)
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

/** HMAC-SHA256 sign a message, return hex. */
async function hmacSign(message: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const sig = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(message),
  )
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

// ─── Password Verification ───────────────────────────────────────────────────

/**
 * Verify a plaintext password against the stored hash.
 * Returns true if the password matches.
 */
export async function verifyPassword(password: string): Promise<boolean> {
  const inputHash = await sha256(password.trim())
  return inputHash === getPasswordHash()
}

// ─── Session Management ──────────────────────────────────────────────────────

/**
 * Create a signed session cookie value.
 * Format: "timestamp_hex.signature_hex"
 */
export async function createSession(): Promise<string> {
  const now = Date.now()
  const timestamp = now.toString(16)
  const payload = `wedding:${timestamp}`
  const signature = await hmacSign(payload, getSessionSecret())
  return `${timestamp}.${signature}`
}

/**
 * Validate a session cookie value.
 * Returns true if the signature is valid and the session hasn't expired.
 */
export async function validateSession(token: string): Promise<boolean> {
  try {
    const [timestampHex, signature] = token.split('.')
    if (!timestampHex || !signature) return false

    const timestamp = parseInt(timestampHex, 16)
    if (!Number.isFinite(timestamp)) return false

    // Check expiration
    const hours = getSessionHours()
    const maxAge = hours * 60 * 60 * 1000
    if (Date.now() - timestamp > maxAge) return false

    // Verify signature
    const payload = `wedding:${timestampHex}`
    const expectedSig = await hmacSign(payload, getSessionSecret())

    // Constant-time comparison
    if (signature.length !== expectedSig.length) return false
    let diff = 0
    for (let i = 0; i < signature.length; i++) {
      diff |= signature.charCodeAt(i) ^ expectedSig.charCodeAt(i)
    }
    return diff === 0
  } catch {
    return false
  }
}

// ─── Cookie Helpers ──────────────────────────────────────────────────────────

/** Build Set-Cookie header string for session. */
export function buildSessionCookie(token: string): string {
  const hours = getSessionHours()
  const maxAge = hours * 60 * 60
  return [
    `${SESSION_COOKIE}=${token}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Strict',
    `Max-Age=${maxAge}`,
    // Secure flag only in production (allows HTTP during dev)
    ...(process.env.NODE_ENV === 'production' ? ['Secure'] : []),
  ].join('; ')
}

/** Build Set-Cookie header to clear the session. */
export function buildClearCookie(): string {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0`
}

/** Extract session token from request Cookie header. */
export function getSessionFromRequest(): string | null {
  const cookie = getRequestHeaders().get('cookie')
  if (!cookie) return null
  const match = cookie.match(new RegExp(`${SESSION_COOKIE}=([^;]+)`))
  return match?.[1] ?? null
}

/**
 * Check if the current request has a valid session.
 * Returns true if authenticated.
 */
export async function isAuthenticated(): Promise<boolean> {
  const token = getSessionFromRequest()
  if (!token) return false
  return validateSession(token)
}

// ─── Rate Limiting ───────────────────────────────────────────────────────────

/**
 * Simple in-memory rate limiter for auth attempts.
 * Tracks attempts per IP address with a sliding window.
 *
 * NOTE: This resets on server restart. For production,
 * use Redis or a persistent store.
 */
const authAttempts = new Map<string, { count: number; firstAttempt: number }>()
const MAX_ATTEMPTS = 5
const WINDOW_MS = 15 * 60 * 1000 // 15 minutes

/** Clean up expired entries periodically. */
function cleanupRateLimit() {
  const now = Date.now()
  for (const [ip, data] of authAttempts) {
    if (now - data.firstAttempt > WINDOW_MS) {
      authAttempts.delete(ip)
    }
  }
}

/**
 * Check if an IP is rate-limited for auth attempts.
 * Returns { allowed: true } or { allowed: false, retryAfter: seconds }.
 */
export function checkRateLimit(ip: string): {
  allowed: boolean
  retryAfter?: number
} {
  cleanupRateLimit()

  const now = Date.now()
  const entry = authAttempts.get(ip)

  if (!entry) {
    return { allowed: true }
  }

  // Reset window if expired
  if (now - entry.firstAttempt > WINDOW_MS) {
    authAttempts.delete(ip)
    return { allowed: true }
  }

  if (entry.count >= MAX_ATTEMPTS) {
    const retryAfter = Math.ceil(
      (WINDOW_MS - (now - entry.firstAttempt)) / 1000,
    )
    return { allowed: false, retryAfter }
  }

  return { allowed: true }
}

/** Record a failed auth attempt for an IP. */
export function recordAuthAttempt(ip: string): void {
  const now = Date.now()
  const entry = authAttempts.get(ip)

  if (!entry || now - entry.firstAttempt > WINDOW_MS) {
    authAttempts.set(ip, { count: 1, firstAttempt: now })
  } else {
    entry.count++
  }
}

/** Clear auth attempts for an IP (on successful login). */
export function clearAuthAttempts(ip: string): void {
  authAttempts.delete(ip)
}

/** Get client IP from request headers. */
export function getClientIp(): string {
  const headers = getRequestHeaders()
  return (
    headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    headers.get('x-real-ip') ||
    '127.0.0.1'
  )
}
