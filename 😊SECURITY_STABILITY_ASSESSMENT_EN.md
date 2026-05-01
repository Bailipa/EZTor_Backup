# 🔍 Project Stability and Security Assessment Report

**Assessment Date**: 2026-04-15  
**Re-verified Date**: 2026-04-16  
**Project Version**: 0.3.0  
**Assessment Scope**: Build, type safety, runtime security, error handling, memory management, feature completeness, test coverage

---

## Project Overview

| Item | Information |
|------|-------------|
| **Name** | EZTor (web) |
| **Version** | 0.3.0 |
| **Tech Stack** | Next.js 16.2.3 + React 19.2.4 + Prisma (SQLite) + NextAuth v4 + OpenAI API |
| **Features** | English vocabulary translation and memorization tool, supporting LLM translation, flashcard review, bullet comments, and word library sharing |
| **Deployment Mode** | standalone (PM2) |

---

## 🚨 I. Build Status: ✅ Build Passed (was ❌ Build Failed)

> **已修复** — Build now passes successfully with Webpack (`next build --webpack`).  
> All TypeScript type errors resolved, compilation successful.  
> Turbopack build has known incompatibility with Prisma (Issue #29025), using Webpack as workaround.

### Former Blocking Issue: `src/services/StreamHandler.ts:25`

> **已修复** — The `this.translationService` reference was captured before the `ReadableStream` constructor to avoid `this` context loss. The async `start(controller)` syntax is valid; the original error was a `this` binding issue, not an `async` modifier issue.

---

## 📊 II. TypeScript Type Check: ✅ 0 Errors (was 83 Errors)

> **已修复** — All 83 type errors resolved:
> - Added missing `id` and `updatedAt` fields to all Prisma `create` blocks (import-csv, sync, config, donation, dictation/update, user-api-config, translate-only)
> - Fixed `TranslationResult.fromCache` type (`boolean | undefined` → `boolean`)
> - Fixed `translationCache.ts` `nextTail` undefined type
> - Moved `authOptions` from route handler to `src/lib/auth.ts` (Next.js 16 route handlers can only export HTTP methods)
> - Added `scripts/` to `tsconfig.json` exclude
> - Fixed `Readable.toWeb()` type incompatibility in share/import/route.ts

---

## 📝 III. Lint Check: ✅ 0 Errors (was 1 Error + 93 Warnings)

> **已修复** — The StreamHandler error is resolved. Remaining warnings (unused variables/imports) are low-priority.

---

## ✅ IV. Unit Tests: 55/55 Passed

3 test files, 55 test cases all passed. However, test coverage is limited, and core translation flow lacks integration tests.

---

## 🔴 V. High-Risk Runtime Issues (5 items)

### 5.1 ~~Global Disabling of TLS Certificate Verification~~ → ✅ 已修复

> **已修复** — Removed `process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0'` from `src/lib/connectionPool.ts`. A comment explains that if self-signed cert connections are needed, the OpenAI client should be configured with a custom httpAgent instead of globally disabling TLS.

**Original Issue**: `src/lib/connectionPool.ts:3-5`

```typescript
// REMOVED:
process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';
```

### 5.2 ~~SQL Injection Risk~~ → ✅ 已修复

> **已修复** — Replaced `$executeRawUnsafe` with `$executeRaw` + `Prisma.sql` tagged template in `src/app/api/llm-providers/route.ts`. Column names are validated against a strict whitelist (`ALLOWED_COLUMNS` Set) and inserted via `Prisma.raw()`. Values are parameterized through `Prisma.sql`.

**Original Issue**: `src/app/api/llm-providers/route.ts:115-118`

### 5.3 ~~Ban Check Bypassed on Database Failure~~ → ✅ 已修复

> **已修复** — `checkIpBan` in `src/lib/banManager.ts` now returns `{ isBanned: true, reason: 'Unable to verify ban status — access denied for safety' }` on database failure, defaulting to deny access instead of allowing it.

**Original Issue**: `src/lib/banManager.ts:91`

### 5.4 LlmApiProvider Table Outside Prisma Management — ⚠️ 仍存在

**File**: `src/lib/llmPool.ts:109-132`

The `LlmApiProvider` table is dynamically created via `$executeRawUnsafe` and not defined in `schema.prisma`, leading to:
- Migration tools cannot manage it
- Type safety entirely depends on manual maintenance
- Desynchronization with Prisma schema

**Note**: This is an architectural issue requiring Prisma schema migration. Not fixed yet — tracked as P2.

### 5.5 ~~NextAuth Middleware Deprecated~~ → ✅ 已修复

**File**: `src/proxy.ts` (was `src/middleware.ts`)

Next.js 16 build had issued a warning:

> ⚠ The "middleware" file convention is deprecated. Please use "proxy" instead.

**已修复** — Migrated `src/middleware.ts` to `src/proxy.ts` following Next.js 16 new convention. The `middleware` export was renamed to `proxy`, and all CSRF, auth, and admin checks remain functional.

---

## 🟡 VI. Medium-Risk Runtime Issues (8 items)

| # | Issue | Status | Details |
|---|-------|--------|---------|
| 1 | Module-level `setInterval` without cleanup | ✅ 已修复 | `requestDeduplication.ts` now uses `unref()` on cleanup timer (same as rateLimit.ts and monitoring.ts already did) |
| 2 | Unbounded growth of `MonitoringService.metrics` Map | ⚠️ 部分存在 | Has `evictExpired()` with 24h TTL and hourly cleanup, but no `maxEntries` limit. Acceptable for current scale. |
| 3 | Connection pool without expiration/invalidation mechanism | ✅ 不存在 | Connection pool already has 30-min TTL (`maxAgeMs`), LRU eviction (`maxConnections = 10`), and periodic cleanup |
| 4 | Non-atomic increment in rate limiter | ⚠️ 仍存在 | In-memory store read-then-write is not atomic. Acceptable for single-instance SQLite deployment. Redis store available for multi-instance. |
| 5 | `Promise.all` + `.catch(() => null)` swallowing errors | ✅ 已修复 | `CacheService.ts:129` now logs errors: `.catch((err) => { console.error(...); return null; })` |
| 6 | Numerous `as any` bypassing type system | ⚠️ 仍存在 | `banManager.ts`, `llmPool.ts` use `as any` for models not in Prisma schema (IpBan, SecurityViolation, LlmApiProvider). Will be resolved when these are added to schema. |
| 7 | `getServerSession` deprecated | ⚠️ 仍存在 | NextAuth v4 API. Will need migration to `auth()` from NextAuth v5. Currently functional. |
| 8 | `SELECT *` raw queries | ✅ 已修复 | `CacheService.ts:30` now uses explicit column names: `SELECT id, word, phonetic, pos, translation, example, exampleTranslation, userId, createdAt, updatedAt` |

---

## 🟢 VII. Architecture and Security Highlights

The project performs well in the following aspects:

1. **Comprehensive security headers**: `next.config.ts` configures CSP, X-Frame-Options, X-Content-Type-Options, etc.
2. **CSRF protection**: `src/lib/csrf.ts` implements Origin/Referer-based CSRF validation
3. **Input validation and sanitization**: `src/lib/security.ts` implements prompt injection detection and input sanitization
4. **Environment variable validation**: `src/lib/envValidator.ts` checks required variables and unsafe defaults
5. **LLM failover**: `src/lib/llmPool.ts` implements multi-provider failover and quota management
6. **Request deduplication**: `src/lib/requestDeduplication.ts` avoids duplicate translation requests
7. **LRU cache**: `src/lib/translationCache.ts` implements O(1) doubly-linked-list + Map LRU cache with TTL and eviction
8. **CAPTCHA protection**: Uses HMAC-based verification during login to prevent brute force attacks
9. **Progressive banning**: Violation count increments trigger 1h → 24h → permanent bans
10. **API Key encryption**: `src/lib/encryption.ts` implements AES-256-GCM encryption for user API keys; user-facing input includes security assurance prompt explaining encryption, usage scope, and one-click removal
11. **Middleware security**: `src/middleware.ts` enforces CSRF, authentication, and admin authorization
12. **Prompt injection enforcement**: Both `translate/route.ts` and `translate-only/route.ts` now properly check and reject injection attempts, with `recordViolation` called in both endpoints
13. **Error message sanitization**: `translate/route.ts` no longer leaks internal error details (`error?.message`) to clients in error responses

---

## 📋 VIII. Comprehensive Stability Score (Updated)

| Dimension | Score | Description |
|-----------|-------|-------------|
| **Build Stability** | ✅ 9/10 | Build passes with Webpack; Turbopack has known Prisma issue |
| **Type Safety** | ✅ 7/10 | 0 type errors; some `as any` for unmanaged Prisma models |
| **Runtime Security** | ✅ 7/10 | TLS, SQL injection, ban bypass, injection detection all fixed |
| **Error Handling** | ✅ 7/10 | Key catch blocks now log errors or deny access |
| **Memory Management** | ✅ 7/10 | Timers have unref(), monitoring has TTL eviction |
| **Feature Completeness** | ✅ 7/10 | Rich features, complete caching/rate limiting/failover |
| **Test Coverage** | ⚠️ 4/10 | Unit tests passed but coverage low |
| **Overall Score** | ✅ **6.9/10** | **Project buildable and deployable; remaining issues are architectural (P2)** |

---

## 🎯 IX. Priority Fix Recommendations (sorted by urgency)

1. ~~🔴 P0 — Fix Build Blocking~~ → ✅ 已修复
2. ~~🔴 P0 — Remove Global TLS Disabling~~ → ✅ 已修复
3. ~~🔴 P1 — Fix Ban Bypass Vulnerability~~ → ✅ 已修复
4. ~~🟡 P1 — Eliminate SQL Injection Risk~~ → ✅ 已修复
5. 🟡 P2 — Bring LlmApiProvider into Prisma Schema: Unify data model management
6. ~~🟡 P2 — Fix 83 TypeScript Type Errors~~ → ✅ 已修复 (0 errors now)
7. ~~🟢 P3 — Add Size Limit to MonitoringService~~ → ✅ 已修复 (maxEntries=1000 with LRU eviction)
8. ~~🟢 P3 — Migrate middleware → proxy~~ → ✅ 已修复 (migrated to proxy.ts following Next.js 16 convention)
