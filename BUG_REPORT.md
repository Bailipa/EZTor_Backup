# Bug Report for mysql-refactor-backup Branch

## Summary
This document lists the bugs and issues identified in the current branch (`mysql-refactor-backup`) after the SQLite to MySQL migration.

## Critical Bugs

### 1. Database Configuration Mismatch
- **File**: `.env`
- **Issue**: `DATABASE_URL` still points to SQLite file (`file:./prisma/dev.db`), but `prisma/schema.prisma` is configured for MySQL.
- **Impact**: Application will fail to connect to database at runtime.
- **Fix**: Update `DATABASE_URL` to a valid MySQL connection string, e.g., `mysql://user:password@localhost:3306/database_name`

### 2. Missing Redis Dependency
- **File**: `src/lib/rateLimit.ts`
- **Issue**: Code imports and uses Redis, but `redis` package is not installed in `package.json`.
- **Impact**: Build fails with "Module not found: Can't resolve 'redis'".
- **Fix**: Either install `redis` package or switch to memory-based rate limiting.

## Configuration Issues

### 3. Next.js Configuration Deprecation
- **File**: `next.config.ts`
- **Issue**: `eslint` configuration is deprecated in Next.js 16. ESLint config should be in `eslint.config.mjs`.
- **Impact**: Build warnings, potential future incompatibility.
- **Fix**: Remove `eslint` from `next.config.ts` and ensure ESLint is configured properly in `eslint.config.mjs`.

### 4. Invalid Next.js Config Options
- **File**: `next.config.ts`
- **Issue**: Unrecognized key `eslint` in config object.
- **Impact**: Build warnings.
- **Fix**: Remove the `eslint` property from the config.

## Security Issues

### 5. Insecure Default Secret
- **File**: `.env`
- **Issue**: `NEXTAUTH_SECRET` has a default insecure value (`dev-secret-key-for-local-testing-only-at-least-32-characters`).
- **Impact**: Security vulnerability in production.
- **Fix**: Generate a secure random secret for production use.

## Missing Tests
- **Issue**: No test files found. `vitest` runs with "no tests".
- **Impact**: No automated testing for the MySQL migration changes.
- **Fix**: Add comprehensive tests for database operations, API endpoints, and critical functionality.

## Potential Runtime Issues
- Database schema changes may require migration scripts.
- Connection pooling and error handling for MySQL need verification.
- Existing data migration from SQLite to MySQL is not addressed.

## Recommendations
1. Fix database URL configuration immediately.
2. Decide on rate limiting strategy (Redis vs Memory).
3. Update Next.js configuration for compatibility.
4. Generate secure secrets for production.
5. Add tests to prevent regressions.
6. Test database operations thoroughly before merging.