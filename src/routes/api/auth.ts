/**
 * POST /api/auth - Password verification endpoint.
 *
 * SECURITY:
 * - Rate-limited per IP (5 attempts per 15 minutes)
 * - Password verified server-side against SHA-256 hash
 * - Returns httpOnly session cookie on success
 * - Constant-time comparison prevents timing attacks
 * - No information leakage on failure (generic error messages)
 */

import { createFileRoute } from '@tanstack/react-router'
import {
  verifyPassword,
  createSession,
  buildSessionCookie,
  checkRateLimit,
  recordAuthAttempt,
  clearAuthAttempts,
  getClientIp,
} from '~/utils/auth'

export const Route = createFileRoute('/api/auth')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const ip = getClientIp()

        // ── Rate limit check ─────────────────────────────────────────
        const rateLimit = checkRateLimit(ip)
        if (!rateLimit.allowed) {
          return Response.json(
            { success: false, error: 'Too many attempts. Try again later.' },
            {
              status: 429,
              headers: {
                'Retry-After': String(rateLimit.retryAfter ?? 900),
              },
            },
          )
        }

        // ── Parse body ───────────────────────────────────────────────
        let password: string
        try {
          const body = (await request.json()) as { password?: unknown }
          if (typeof body.password !== 'string' || body.password.length === 0) {
            return Response.json(
              { success: false, error: 'Password required.' },
              { status: 400 },
            )
          }
          password = body.password
        } catch {
          return Response.json(
            { success: false, error: 'Invalid request body.' },
            { status: 400 },
          )
        }

        // ── Password length guard (prevent abuse with huge payloads) ─
        if (password.length > 1024) {
          recordAuthAttempt(ip)
          return Response.json(
            { success: false, error: 'Incorrect password.' },
            { status: 401 },
          )
        }

        // ── Verify password ──────────────────────────────────────────
        const valid = await verifyPassword(password)

        if (!valid) {
          recordAuthAttempt(ip)
          return Response.json(
            { success: false, error: 'Incorrect password.' },
            { status: 401 },
          )
        }

        // ── Success: issue session ───────────────────────────────────
        clearAuthAttempts(ip)
        const token = await createSession()

        return Response.json(
          { success: true },
          {
            status: 200,
            headers: {
              'Set-Cookie': buildSessionCookie(token),
            },
          },
        )
      },
    },
  },
})
