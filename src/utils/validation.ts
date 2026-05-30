/**
 * File validation utilities for wedding photo uploads.
 *
 * SECURITY CONTROLS:
 * - MIME type allowlist (images only)
 * - Magic byte validation (prevents disguised executables)
 * - File size limits (configurable, default 25MB)
 * - Filename sanitization (strips path traversal, special chars)
 * - Batch size limits (max files per upload)
 */

// ─── Configuration ───────────────────────────────────────────────────────────

/** Allowed MIME types for photo uploads. */
const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
  'image/gif',
  'image/tiff',
  'image/avif',
])

/** Magic bytes for image format detection. */
const MAGIC_BYTES: Array<{ mime: string; bytes: number[]; offset?: number }> = [
  { mime: 'image/jpeg', bytes: [0xff, 0xd8, 0xff] },
  { mime: 'image/png', bytes: [0x89, 0x50, 0x4e, 0x47] },
  { mime: 'image/gif', bytes: [0x47, 0x49, 0x46, 0x38] },
  { mime: 'image/webp', bytes: [0x52, 0x49, 0x46, 0x46] }, // RIFF header
  { mime: 'image/tiff', bytes: [0x49, 0x49, 0x2a, 0x00] }, // Little-endian TIFF
  // Big-endian TIFF
  { mime: 'image/tiff', bytes: [0x4d, 0x4d, 0x00, 0x2a] },
]

/** Maximum file size in bytes (default 25MB). */
const MAX_FILE_SIZE = 25 * 1024 * 1024

/** Maximum number of files per batch upload. */
const MAX_FILES_PER_BATCH = 100

// ─── Validation Functions ────────────────────────────────────────────────────

/** Check if a MIME type is in the allowlist. */
export function isAllowedMimeType(mime: string): boolean {
  return ALLOWED_MIME_TYPES.has(mime.toLowerCase())
}

/**
 * Validate magic bytes of a file buffer.
 * Returns the detected MIME type or null if unrecognized.
 */
export function detectMimeType(buffer: ArrayBuffer): string | null {
  const bytes = new Uint8Array(buffer.slice(0, 12))
  for (const { mime, bytes: magic, offset = 0 } of MAGIC_BYTES) {
    const match = magic.every((byte, i) => bytes[offset + i] === byte)
    if (match) return mime
  }
  return null
}

/**
 * Sanitize a filename for safe storage.
 * - Strips path separators and traversal sequences
 * - Removes special characters except hyphens, underscores, dots
 * - Limits length
 * - Preserves extension
 */
export function sanitizeFilename(name: string): string {
  // Strip path separators and traversal
  let safe = name.replace(/^.*[/\\]/, '').replace(/\.\./g, '')

  // Replace special chars with underscores
  safe = safe.replace(/[^a-zA-Z0-9._-]/g, '_')

  // Collapse multiple underscores/dots
  safe = safe.replace(/_{2,}/g, '_').replace(/\.{2,}/g, '.')

  // Limit length (preserve extension)
  const ext = safe.lastIndexOf('.')
  if (ext > 0 && safe.length > 200) {
    const extension = safe.slice(ext)
    safe = safe.slice(0, 200 - extension.length) + extension
  } else if (safe.length > 200) {
    safe = safe.slice(0, 200)
  }

  // Ensure non-empty
  if (!safe || safe === '.' || safe === '..') {
    safe = 'photo.jpg'
  }

  return safe
}

/** Validation result for a single file. */
export interface FileValidationResult {
  valid: boolean
  error?: string
  sanitizedName?: string
  detectedMime?: string
}

/**
 * Validate a single file for upload.
 * Checks MIME type, magic bytes, size, and filename.
 */
export async function validateFile(
  file: File,
): Promise<FileValidationResult> {
  // Size check
  if (file.size > MAX_FILE_SIZE) {
    return {
      valid: false,
      error: `File too large (${(file.size / 1024 / 1024).toFixed(1)}MB). Max ${MAX_FILE_SIZE / 1024 / 1024}MB.`,
    }
  }

  if (file.size === 0) {
    return { valid: false, error: 'Empty file.' }
  }

  // MIME type check (from browser)
  if (!isAllowedMimeType(file.type)) {
    return {
      valid: false,
      error: `Unsupported file type: ${file.type || 'unknown'}. Only images allowed.`,
    }
  }

  // Magic byte validation (first 12 bytes)
  const header = await file.slice(0, 12).arrayBuffer()
  const detectedMime = detectMimeType(header)

  if (!detectedMime) {
    return {
      valid: false,
      error: 'File content does not match any known image format.',
    }
  }

  // Cross-check: browser MIME vs magic bytes
  // Allow some flexibility for HEIC/HEIF/AVIF (magic bytes differ)
  const browserMime = file.type.toLowerCase()
  if (
    browserMime.startsWith('image/') &&
    !browserMime.includes('heic') &&
    !browserMime.includes('heif') &&
    !browserMime.includes('avif') &&
    !browserMime.startsWith(detectedMime)
  ) {
    return {
      valid: false,
      error: `File extension says ${browserMime} but content is ${detectedMime}. Possible file disguise.`,
    }
  }

  return {
    valid: true,
    sanitizedName: sanitizeFilename(file.name),
    detectedMime,
  }
}

/**
 * Validate a batch of files.
 * Returns per-file results and rejects the whole batch if too many files.
 */
export async function validateBatch(
  files: File[],
): Promise<{
  valid: boolean
  error?: string
  results: FileValidationResult[]
}> {
  if (files.length === 0) {
    return { valid: false, error: 'No files selected.', results: [] }
  }

  if (files.length > MAX_FILES_PER_BATCH) {
    return {
      valid: false,
      error: `Too many files (${files.length}). Max ${MAX_FILES_PER_BATCH} per batch.`,
      results: [],
    }
  }

  const results = await Promise.all(files.map(validateFile))
  const allValid = results.every((r) => r.valid)

  return {
    valid: allValid,
    error: allValid
      ? undefined
      : `${results.filter((r) => !r.valid).length} file(s) failed validation.`,
    results,
  }
}

/** Get max file size in MB (for UI display). */
export function getMaxFileSizeMB(): number {
  return MAX_FILE_SIZE / 1024 / 1024
}

/** Get max files per batch (for UI display). */
export function getMaxFilesPerBatch(): number {
  return MAX_FILES_PER_BATCH
}
