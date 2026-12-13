# Engineering reference

## Architecture

Browser: HTML/CSS/JavaScript → camera → MediaPipe landmarks → joint geometry → repetition state machine → session summary.

Local server: FastAPI REST endpoints → authentication/ownership validation → SQLite. Browser sends JSON summaries only, never video.

## Database model

- `users`: id PK; name; email UNIQUE case-insensitive; salted password hash; role; created_at.
- `auth_sessions`: token_hash PK; user_id FK users CASCADE; expires. Index on user_id.
- `workouts`: id PK; user_id FK users CASCADE; exercise; reps; target; duration seconds; source; tracking percentage; created_at. Composite index on user_id/created_at DESC.
- `rate_limits`: SHA-256 key PK; attempt count; expiry. Separate IP/account keys, 15-minute windows.

A user has many authentication sessions and workout summaries. Simulation and camera summaries share the schema but remain explicitly labelled. The API returns the latest 5,000 sessions per account.

## API contracts

| Method | Endpoint | Input | Result |
|---|---|---|---|
| GET | /api/health | None | service/status/version |
| POST | /api/auth/register | name, email, password (10–128 chars) | 201 public user; sets session cookie |
| POST | /api/auth/login | email, password | public user; rotates current cookie |
| POST | /api/auth/logout | None | clears server session and cookie |
| GET | /api/auth/me | Session cookie | id/name/email/role |
| GET | /api/sessions | Session cookie | User-owned summary array |
| POST | /api/sessions | id, exercise, reps, target, duration, source, tracking, created_at | 201 saved ID |
| DELETE | /api/sessions/{id} | Session cookie | deletes owned summary; 404 otherwise |
| GET | /api/admin/overview | Admin session cookie | registered user count; grouped aggregate usage |

Error statuses: 401 unauthenticated, 403 wrong role/origin, 404 missing owned record, 409 duplicate, 413 oversized body, 415 non-JSON, 422 invalid fields, 429 auth rate limit.

OpenAPI is served at /docs and /openapi.json by FastAPI. Passwords are hashed using scrypt N=16384, r=8, p=1 with 16-byte random salts. Authentication tokens have 32 random bytes; only SHA-256 token hashes are persisted. Production HTTPS must enable Secure cookies via environment configuration. Python is the backend; no server-side video inference is performed.

## Rep state machine

Start unready → stable extended position → ready → stable flexed position → lowered → stable extension → increment and ready.

Threshold crossing must persist at least 140 ms. Minimum bottom-to-return interval 350 ms; repetition cooldown 900 ms. Exponential angle smoothing uses elapsed time with a 100 ms time constant (alpha = 1 - exp(-dt/100)), so slower inference does not progressively flatten the movement range. Tracking gaps over 700 ms invalidate an incomplete cycle. Landmark visibility must be at least .65. Angles are calculated from MediaPipe world landmarks, and 2D frame boundaries reject cropped landmarks. The selected side is the most visible usable side. Only the exercise angle joints gate counting; ankles do not gate push-up elbow tracking.

Thresholds:

| Exercise | Joint | Flexed | Extended |
|---|---|---|---|
| Squat | Knee | ≤105° | ≥160° |
| Push-up | Elbow | ≤100° | ≥155° |
| Hip hinge | Hip | ≤110° | ≥160° |

These thresholds are implementation heuristics, not clinical standards. Push-up shoulder–hip–ankle alignment below 155° produces a reset-position cue, but counted reps are based on elbow cycles. No quantified form accuracy has been established.

## Validation plan for submission

Recruit consenting adult volunteers, record exercise trials with a trainer's permission, label complete/partial reps and specific form faults, compare repetition error and cue precision/recall, measure frame latency on target devices, and document low-light/cropping failure rates. Separate measured results from simulation. Keep consented footage outside the app repository and avoid claiming unmeasured results.
