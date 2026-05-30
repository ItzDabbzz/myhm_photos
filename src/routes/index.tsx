/**
 * Password Lock Page - The only page visitors see initially.
 *
 * FLOW:
 * 1. Visitor arrives at /
 * 2. Enters the shared wedding password
 * 3. On success, redirect to /upload
 *
 * Uses TanStack Form for form state management and validation.
 */

import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useForm } from '@tanstack/react-form'
import * as React from 'react'

export const Route = createFileRoute('/')({
  component: PasswordLock,
})

function PasswordLock() {
  const navigate = useNavigate()
  const [error, setError] = React.useState<string | null>(null)
  const [isLoading, setIsLoading] = React.useState(false)

  const form = useForm({
    defaultValues: {
      password: '',
    },
    onSubmit: async ({ value }) => {
      setError(null)
      setIsLoading(true)

      try {
        const res = await fetch('/api/auth', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ password: value.password }),
        })

        const data = (await res.json()) as {
          success: boolean
          error?: string
        }

        if (data.success) {
          navigate({ to: '/upload' })
        } else {
          setError(data.error || 'Incorrect password.')
        }
      } catch {
        setError('Connection error. Please try again.')
      } finally {
        setIsLoading(false)
      }
    },
  })

  return (
    <div className="lock-screen">
      <div className="lock-card animate-fade-in">
        {/* Lock Icon */}
        <svg
          className="lock-icon"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
          <path d="M7 11V7a5 5 0 0 1 10 0v4" />
        </svg>

        {/* Title */}
        <h1 className="text-2xl font-semibold text-center mb-2 text-gray-900">
          Share Your Photos
        </h1>
        <p className="text-sm text-gray-500 text-center mb-8">
          Enter the password to upload your wedding photos
        </p>

        {/* Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault()
            form.handleSubmit()
          }}
        >
          <form.Field
            name="password"
            validators={{
              onSubmit: ({ value }) => {
                if (!value.trim()) return 'Password is required'
                return undefined
              },
            }}
          >
            {(field) => (
              <input
                type="password"
                className="lock-input"
                placeholder="Password"
                autoComplete="current-password"
                autoFocus
                value={field.state.value}
                onChange={(e) => field.handleChange(e.target.value)}
                onBlur={field.handleBlur}
                disabled={isLoading}
              />
            )}
          </form.Field>

          {/* Error message */}
          {error && (
            <p className="lock-error animate-fade-in" role="alert">
              {error}
            </p>
          )}

          {/* Submit */}
          <div className="mt-4">
            <form.Subscribe selector={(state) => [state.canSubmit, state.isSubmitting]}>
              {([canSubmit, isSubmitting]) => (
                <button
                  type="submit"
                  className="lock-button"
                  disabled={!canSubmit || isLoading}
                >
                  {isLoading || isSubmitting ? (
                    <span className="inline-flex items-center gap-2">
                      <svg
                        className="w-5 h-5 animate-spin"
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
                      Verifying...
                    </span>
                  ) : (
                    'Enter'
                  )}
                </button>
              )}
            </form.Subscribe>
          </div>
        </form>
      </div>
    </div>
  )
}
