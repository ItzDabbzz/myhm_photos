/**
 * POST /api/upload - Photo upload endpoint.
 *
 * SECURITY:
 * - Requires valid session cookie (checked server-side)
 * - Validates file MIME types and magic bytes
 * - Sanitizes filenames to prevent path traversal
 * - Limits file size (25MB) and batch size (100 files)
 * - Stores files with timestamp prefix to prevent collisions
 *
 * STORAGE:
 * - Files are saved to ./uploads/ directory (configurable via WEDDING_UPLOAD_DIR)
 * - In production, replace with S3/GCS/blob storage
 */

import { createFileRoute } from '@tanstack/react-router'
import { isAuthenticated } from '~/utils/auth'
import { validateFile, sanitizeFilename } from '~/utils/validation'
import { writeFile, mkdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'

// ─── Configuration ───────────────────────────────────────────────────────────

function getUploadDir(): string {
  const dir = process.env.WEDDING_UPLOAD_DIR || './uploads'
  return resolve(dir)
}

// ─── Route Handler ───────────────────────────────────────────────────────────

export const Route = createFileRoute('/api/upload')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // ── Auth check ─────────────────────────────────────────────
        const authenticated = await isAuthenticated()
        if (!authenticated) {
          return Response.json(
            { success: false, error: 'Unauthorized.' },
            { status: 401 },
          )
        }

        // ── Parse multipart form data ──────────────────────────────
        let formData: FormData
        try {
          formData = await request.formData()
        } catch {
          return Response.json(
            { success: false, error: 'Invalid form data.' },
            { status: 400 },
          )
        }

        const files = formData.getAll('photos').filter(
          (f): f is File => f instanceof File,
        )

        if (files.length === 0) {
          return Response.json(
            { success: false, error: 'No files provided.' },
            { status: 400 },
          )
        }

        if (files.length > 100) {
          return Response.json(
            { success: false, error: 'Too many files. Max 100 per batch.' },
            { status: 400 },
          )
        }

        // ── Ensure upload directory exists ──────────────────────────
        const uploadDir = getUploadDir()
        try {
          await mkdir(uploadDir, { recursive: true })
        } catch {
          return Response.json(
            { success: false, error: 'Server storage error.' },
            { status: 500 },
          )
        }

        // ── Process each file ───────────────────────────────────────
        const results: Array<{
          filename: string
          success: boolean
          error?: string
        }> = []

        for (const file of files) {
          // Validate
          const validation = await validateFile(file)
          if (!validation.valid) {
            results.push({
              filename: file.name,
              success: false,
              error: validation.error,
            })
            continue
          }

          // Build safe filename with timestamp prefix
          const timestamp = Date.now().toString(36)
          const random = Math.random().toString(36).slice(2, 6)
          const safeName = sanitizeFilename(file.name)
          const storedName = `${timestamp}-${random}-${safeName}`

          // Write to disk
          try {
            const buffer = await file.arrayBuffer()
            const filePath = join(uploadDir, storedName)
            await writeFile(filePath, new Uint8Array(buffer))
            results.push({ filename: safeName, success: true })
          } catch {
            results.push({
              filename: safeName,
              success: false,
              error: 'Failed to save file.',
            })
          }
        }

        const successCount = results.filter((r) => r.success).length
        const failCount = results.filter((r) => !r.success).length

        return Response.json({
          success: failCount === 0,
          uploaded: successCount,
          failed: failCount,
          results,
        })
      },
    },
  },
})
