# MySQL Migration Fix Roadmap

## Overview
This roadmap outlines the steps to fix the bugs identified in the `mysql-refactor-backup` branch. Priority is given to critical issues that prevent the application from running.

## Phase 1: Critical Fixes (Must Do First)

### 1. Fix Database Configuration
**Priority**: Critical  
**Time Estimate**: 15 minutes  
**Steps**:
- Update `.env` file: Change `DATABASE_URL` from SQLite to MySQL format
- Example: `DATABASE_URL="mysql://user:password@localhost:3306/eztor_db"`
- Ensure MySQL server is running and database exists
- Test connection with `npx prisma db push`

**Dependencies**: None  
**Risk**: High - App won't start without this

### 2. Resolve Redis Dependency Issue
**Priority**: Critical  
**Time Estimate**: 10 minutes  
**Steps**:
- Option A: Install Redis package: `npm install redis`
- Option B: Modify `rateLimit.ts` to use memory store only (remove Redis imports)
- If choosing Option B, update `RateLimitStore` to always use `MemoryRateLimitStore`

**Dependencies**: Database config fixed  
**Risk**: Medium - Build fails without this

## Phase 2: Configuration Fixes

### 3. Update Next.js Configuration
**Priority**: High  
**Time Estimate**: 20 minutes  
**Steps**:
- Remove `eslint` property from `next.config.ts`
- Verify ESLint configuration in `eslint.config.mjs` is correct
- Test build: `npm run build` should have no warnings

**Dependencies**: None  
**Risk**: Low - Warnings only

### 4. Secure Environment Variables
**Priority**: High (for production)  
**Time Estimate**: 10 minutes  
**Steps**:
- Generate secure NEXTAUTH_SECRET: Use `openssl rand -base64 32`
- Update `.env` with secure values
- Add `.env` to `.gitignore` if not already
- Document required environment variables

**Dependencies**: None  
**Risk**: High for production deployment

## Phase 3: Testing and Validation

### 5. Add Basic Tests
**Priority**: Medium  
**Time Estimate**: 1-2 hours  
**Steps**:
- Create test files for critical API routes
- Test database operations (CRUD)
- Test authentication flow
- Test rate limiting
- Run `npm run test` successfully

**Dependencies**: Database and Redis fixes  
**Risk**: Low - Missing tests don't break app

### 6. Data Migration
**Priority**: Medium  
**Time Estimate**: 30 minutes  
**Steps**:
- Export data from SQLite: `npx prisma db pull`
- Create MySQL migration scripts
- Import data to MySQL: `npx prisma db push`
- Verify data integrity

**Dependencies**: Database config fixed  
**Risk**: Medium - Data loss possible

## Phase 4: Integration Testing

### 7. End-to-End Testing
**Priority**: Medium  
**Time Estimate**: 1 hour  
**Steps**:
- Start application: `npm run dev`
- Test all major features:
  - User registration/login
  - Translation API
  - Flashcard operations
  - Admin functions
- Monitor for runtime errors

**Dependencies**: All previous fixes  
**Risk**: Low - Identifies remaining issues

### 8. Performance Testing
**Priority**: Low  
**Time Estimate**: 30 minutes  
**Steps**:
- Test with multiple concurrent users
- Monitor database connection pooling
- Check rate limiting under load
- Profile memory usage

**Dependencies**: All fixes complete  
**Risk**: Low - Optimization

## Success Criteria
- `npm run build` passes without errors or warnings
- `npm run dev` starts successfully
- All API endpoints respond correctly
- Database operations work with MySQL
- Basic authentication flow works
- No security warnings in production

## Rollback Plan
If fixes fail:
- Switch back to `main` branch
- Keep `mysql-refactor-backup` for future work
- Document lessons learned

## Timeline Estimate
- Phase 1: 30 minutes
- Phase 2: 30 minutes
- Phase 3: 2-3 hours
- Phase 4: 1.5 hours
- Total: ~4-5 hours for complete fix