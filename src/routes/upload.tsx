/**
 * Photo Upload Page - Where authenticated guests upload wedding photos.
 *
 * FEATURES:
 * - Drag and drop support
 * - File picker with multiple selection
 * - Camera capture on mobile (accept="image/*" capture="environment")
 * - Thumbnail previews
 * - Per-file progress and status
 * - Batch upload with progress bar
 * - Remove individual files before upload
 *
 * SECURITY:
 * - Page checks auth on load (redirects to / if not authenticated)
 * - Upload endpoint re-validates auth server-side
 */

import { createFileRoute, useNavigate } from '@tanstack/react-router'
import * as React from 'react'

export const Route = createFileRoute('/upload')({
  component: PhotoUpload,
})

// ─── Types ───────────────────────────────────────────────────────────────────

interface FileWithPreview {
  file: File
  id: string
  preview: string
  status: 'pending' | 'uploading' | 'done' | 'error'
  error?: string
}

// ─── Component ───────────────────────────────────────────────────────────────

function PhotoUpload() {
  const navigate = useNavigate()
  const [files, setFiles] = React.useState<FileWithPreview[]>([])
  const [isDragging, setIsDragging] = React.useState(false)
  const [isUploading, setIsUploading] = React.useState(false)
  const [uploadProgress, setUploadProgress] = React.useState(0)
  const [uploadResult, setUploadResult] = React.useState<{
    success: number
    failed: number
  } | null>(null)
  const [isCheckingAuth, setIsCheckingAuth] = React.useState(true)
  const fileInputRef = React.useRef<HTMLInputElement>(null)
  const dragCountRef = React.useRef(0)

  // ── Auth check on mount ──────────────────────────────────────────
  React.useEffect(() => {
    async function checkAuth() {
      try {
        const res = await fetch('/api/auth', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ password: '' }),
        })
        // If we get 401, we're not authenticated
        if (res.status === 401) {
          navigate({ to: '/' })
          return
        }
        // If we get 429 (rate limit) or 400, we have a valid session
        // (the empty password check returns 400/401, but 401 specifically means no session)
        setIsCheckingAuth(false)
      } catch {
        navigate({ to: '/' })
      }
    }
    checkAuth()
  }, [navigate])

  // ── Cleanup preview URLs on unmount ──────────────────────────────
  React.useEffect(() => {
    return () => {
      for (const f of files) {
        URL.revokeObjectURL(f.preview)
      }
    }
  }, [files])

  // ── Add files to the queue ───────────────────────────────────────
  const addFiles = React.useCallback((newFiles: FileList | File[]) => {
    const fileArray = Array.from(newFiles)
    const imageFiles = fileArray.filter((f) => f.type.startsWith('image/'))

    if (imageFiles.length === 0) return

    const withPreviews: FileWithPreview[] = imageFiles.map((file) => ({
      file,
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      preview: URL.createObjectURL(file),
      status: 'pending' as const,
    }))

    setFiles((prev) => [...prev, ...withPreviews])
  }, [])

  // ── Remove a file from the queue ─────────────────────────────────
  const removeFile = React.useCallback((id: string) => {
    setFiles((prev) => {
      const file = prev.find((f) => f.id === id)
      if (file) URL.revokeObjectURL(file.preview)
      return prev.filter((f) => f.id !== id)
    })
  }, [])

  // ── Clear all files ──────────────────────────────────────────────
  const clearAll = React.useCallback(() => {
    for (const f of files) {
      URL.revokeObjectURL(f.preview)
    }
    setFiles([])
    setUploadResult(null)
  }, [files])

  // ── Drag and drop handlers ───────────────────────────────────────
  const handleDragEnter = React.useCallback(
    (e: React.DragEvent) => {
      e.preventDefault()
      e.stopPropagation()
      dragCountRef.current++
      if (dragCountRef.current === 1) {
        setIsDragging(true)
      }
    },
    [],
  )

  const handleDragLeave = React.useCallback(
    (e: React.DragEvent) => {
      e.preventDefault()
      e.stopPropagation()
      dragCountRef.current--
      if (dragCountRef.current === 0) {
        setIsDragging(false)
      }
    },
    [],
  )

  const handleDragOver = React.useCallback(
    (e: React.DragEvent) => {
      e.preventDefault()
      e.stopPropagation()
    },
    [],
  )

  const handleDrop = React.useCallback(
    (e: React.DragEvent) => {
      e.preventDefault()
      e.stopPropagation()
      dragCountRef.current = 0
      setIsDragging(false)

      if (e.dataTransfer.files.length > 0) {
        addFiles(e.dataTransfer.files)
      }
    },
    [addFiles],
  )

  // ── File input change handler ────────────────────────────────────
  const handleFileChange = React.useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      if (e.target.files && e.target.files.length > 0) {
        addFiles(e.target.files)
        // Reset input so the same file can be selected again
        e.target.value = ''
      }
    },
    [addFiles],
  )

  // ── Upload all pending files ─────────────────────────────────────
  const handleUpload = React.useCallback(async () => {
    const pendingFiles = files.filter((f) => f.status === 'pending')
    if (pendingFiles.length === 0) return

    setIsUploading(true)
    setUploadProgress(0)
    setUploadResult(null)

    // Mark all as uploading
    setFiles((prev) =>
      prev.map((f) =>
        f.status === 'pending' ? { ...f, status: 'uploading' as const } : f,
      ),
    )

    // Build FormData
    const formData = new FormData()
    for (const f of pendingFiles) {
      formData.append('photos', f.file)
    }

    try {
      const res = await fetch('/api/upload', {
        method: 'POST',
        body: formData,
      })

      const data = (await res.json()) as {
        success: boolean
        uploaded: number
        failed: number
        results: Array<{
          filename: string
          success: boolean
          error?: string
        }>
      }

      // Update file statuses based on results
      if (data.results) {
        setFiles((prev) => {
          const updated = [...prev]
          let resultIndex = 0

          for (let i = 0; i < updated.length; i++) {
            if (updated[i].status === 'uploading') {
              const result = data.results[resultIndex]
              if (result) {
                updated[i] = {
                  ...updated[i],
                  status: result.success ? 'done' : 'error',
                  error: result.error,
                }
              }
              resultIndex++
            }
          }

          return updated
        })
      }

      setUploadProgress(100)
      setUploadResult({
        success: data.uploaded ?? 0,
        failed: data.failed ?? 0,
      })
    } catch {
      // Mark all uploading files as error
      setFiles((prev) =>
        prev.map((f) =>
          f.status === 'uploading'
            ? { ...f, status: 'error' as const, error: 'Upload failed.' }
            : f,
        ),
      )
      setUploadResult({ success: 0, failed: pendingFiles.length })
    } finally {
      setIsUploading(false)
    }
  }, [files])

  // ── Counts ───────────────────────────────────────────────────────
  const pendingCount = files.filter((f) => f.status === 'pending').length
  const doneCount = files.filter((f) => f.status === 'done').length
  const errorCount = files.filter((f) => f.status === 'error').length

  // ── Loading state ────────────────────────────────────────────────
  if (isCheckingAuth) {
    return (
      <div className="upload-screen flex items-center justify-center">
        <div className="animate-pulse-subtle text-gray-400">Loading...</div>
      </div>
    )
  }

  // ── Render ───────────────────────────────────────────────────────
  return (
    <div className="upload-screen">
      {/* Header */}
      <div className="upload-header">
        <div className="max-w-lg mx-auto px-4 py-4 flex items-center justify-between">
          <h1 className="text-lg font-semibold text-gray-900">
            Share Photos
          </h1>
          <button
            onClick={() => {
              document.cookie =
                'wedding_session=; Path=/; Max-Age=0'
              navigate({ to: '/' })
            }}
            className="text-sm text-gray-500 hover:text-gray-900 transition-colors cursor-pointer"
          >
            Sign out
          </button>
        </div>
      </div>

      <div className="max-w-lg mx-auto px-4 py-6 space-y-6">
        {/* Dropzone */}
        <div
          className={`upload-dropzone ${isDragging ? 'drag-active' : ''}`}
          onDragEnter={handleDragEnter}
          onDragLeave={handleDragLeave}
          onDragOver={handleDragOver}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              fileInputRef.current?.click()
            }
          }}
        >
          {/* Hidden file inputs */}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={handleFileChange}
          />
          {/* Camera capture for mobile */}
          <input
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={handleFileChange}
            id="camera-capture"
          />

          {/* Dropzone content */}
          <div className="upload-dropzone-icon">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="17 8 12 3 7 8" />
              <line x1="12" y1="3" x2="12" y2="15" />
            </svg>
          </div>

          <p className="text-center text-gray-600 font-medium">
            {isDragging
              ? 'Drop photos here'
              : 'Tap to select photos'}
          </p>
          <p className="text-center text-sm text-gray-400 mt-1">
            or drag and drop • JPG, PNG, WebP, HEIC • max 25MB each
          </p>

          {/* Mobile camera button */}
          <div className="mt-4 flex justify-center sm:hidden">
            <label
              htmlFor="camera-capture"
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium
                text-gray-700 bg-gray-100 rounded-lg cursor-pointer
                hover:bg-gray-200 transition-colors"
              onClick={(e) => e.stopPropagation()}
            >
              <svg
                className="w-4 h-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                <circle cx="12" cy="13" r="4" />
              </svg>
              Take Photo
            </label>
          </div>
        </div>

        {/* File list */}
        {files.length > 0 && (
          <div className="space-y-3">
            {/* Header with count and clear */}
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-gray-700">
                {files.length} photo{files.length !== 1 ? 's' : ''} selected
                {doneCount > 0 && (
                  <span className="text-gray-400">
                    {' '}
                    • {doneCount} uploaded
                  </span>
                )}
                {errorCount > 0 && (
                  <span className="text-red-500">
                    {' '}
                    • {errorCount} failed
                  </span>
                )}
              </p>
              <button
                onClick={clearAll}
                disabled={isUploading}
                className="text-sm text-gray-500 hover:text-gray-900 transition-colors
                  disabled:opacity-50 cursor-pointer"
              >
                Clear all
              </button>
            </div>

            {/* Thumbnails grid */}
            <div className="grid grid-cols-3 gap-2">
              {files.map((f) => (
                <div key={f.id} className="relative group aspect-square">
                  <img
                    src={f.preview}
                    alt={f.file.name}
                    className="w-full h-full object-cover rounded-lg"
                    loading="lazy"
                  />
                  {/* Status overlay */}
                  {f.status === 'uploading' && (
                    <div className="absolute inset-0 bg-black/30 rounded-lg flex items-center justify-center">
                      <svg
                        className="w-6 h-6 text-white animate-spin"
                        viewBox="0 0 24 24"
                        fill="none"
                      >
                        <circle
                          cx="12"
                          cy="12"
                          r="10"
                          stroke="currentColor"
                          strokeWidth="4"
                          className="opacity-25"
                        />
                        <path
                          fill="currentColor"
                          d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
                          className="opacity-75"
                        />
                      </svg>
                    </div>
                  )}
                  {f.status === 'done' && (
                    <div className="absolute inset-0 bg-black/30 rounded-lg flex items-center justify-center">
                      <svg
                        className="w-6 h-6 text-white"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="3"
                      >
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    </div>
                  )}
                  {f.status === 'error' && (
                    <div className="absolute inset-0 bg-red-500/30 rounded-lg flex items-center justify-center">
                      <svg
                        className="w-6 h-6 text-white"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="3"
                      >
                        <line x1="18" y1="6" x2="6" y2="18" />
                        <line x1="6" y1="6" x2="18" y2="18" />
                      </svg>
                    </div>
                  )}
                  {/* Remove button */}
                  {f.status === 'pending' && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation()
                        removeFile(f.id)
                      }}
                      className="absolute top-1 right-1 w-6 h-6 bg-black/50 rounded-full
                        flex items-center justify-center opacity-0 group-hover:opacity-100
                        transition-opacity cursor-pointer"
                    >
                      <svg
                        className="w-3 h-3 text-white"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="3"
                      >
                        <line x1="18" y1="6" x2="6" y2="18" />
                        <line x1="6" y1="6" x2="18" y2="18" />
                      </svg>
                    </button>
                  )}
                </div>
              ))}
            </div>

            {/* Progress bar */}
            {isUploading && (
              <div className="upload-progress">
                <div
                  className="upload-progress-bar"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
            )}

            {/* Upload result summary */}
            {uploadResult && !isUploading && (
              <div
                className={`text-center text-sm py-3 rounded-xl animate-fade-in ${
                  uploadResult.failed === 0
                    ? 'bg-gray-50 text-gray-700'
                    : 'bg-red-50 text-red-700'
                }`}
              >
                {uploadResult.failed === 0 ? (
                  <span className="inline-flex items-center gap-2">
                    <svg
                      className="w-4 h-4"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                    >
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                    {uploadResult.success} photo
                    {uploadResult.success !== 1 ? 's' : ''} uploaded
                    successfully!
                  </span>
                ) : (
                  <span>
                    {uploadResult.success} uploaded, {uploadResult.failed} failed
                  </span>
                )}
              </div>
            )}

            {/* Upload button */}
            {pendingCount > 0 && (
              <button
                onClick={handleUpload}
                disabled={isUploading}
                className="upload-submit"
              >
                {isUploading
                  ? 'Uploading...'
                  : `Upload ${pendingCount} Photo${pendingCount !== 1 ? 's' : ''}`}
              </button>
            )}

            {/* Add more button */}
            {!isUploading && (
              <button
                onClick={() => fileInputRef.current?.click()}
                className="w-full py-3 text-sm font-medium text-gray-500 bg-gray-50
                  rounded-xl hover:bg-gray-100 transition-colors cursor-pointer"
              >
                + Add More Photos
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
