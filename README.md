# Wedding Photo Upload

A secure, mobile-first photo upload site for wedding guests.

## Stack

- **TanStack Start** (RC) — Full-stack React framework
- **TanStack Router** — File-based routing
- **TanStack Form** — Form state management
- **Tailwind CSS v4** — Styling
- **Vite 8** — Build tool

## Security Features

- Password-protected access (SHA-256 hashed, never stored in plaintext)
- HMAC-SHA256 signed session tokens (httpOnly, SameSite=Strict cookies)
- Rate limiting on authentication (5 attempts per 15 minutes per IP)
- File type validation (MIME type + magic byte verification)
- Filename sanitization (prevents path traversal)
- File size limits (25MB per file, 100 files per batch)
- No user system — single shared password for all guests

## Quick Start

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Create your .env file:**
   ```bash
   cp .env.example .env
   ```

3. **Generate a password hash:**
   ```bash
   node -e "crypto.subtle.digest('SHA-256', new TextEncoder().encode('your-wedding-password')).then(h => console.log(Array.from(new Uint8Array(h)).map(b => b.toString(16).padStart(2,'0')).join('')))"
   ```

4. **Generate a session secret:**
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

5. **Update .env** with your password hash and session secret.

6. **Run dev server:**
   ```bash
   npm run dev
   ```

7. **Open** `http://localhost:3000`

## Production Build

```bash
npm run build
npm run start
```

## File Storage

Uploaded photos are saved to `./uploads/` by default.
Configure with `WEDDING_UPLOAD_DIR` in `.env`.

For production, consider using S3, GCS, or Cloudflare R2 instead of local storage.

## Mobile Support

- Responsive design (mobile-first)
- Camera capture on mobile devices
- Touch-friendly drag and drop
- Supports HEIC/HEIF (iPhone photos)
