#!/bin/bash
set -e

# Build DATABASE_URL from individual env vars if not set
if [ -z "$DATABASE_URL" ]; then
  DB_HOST="${DB_HOST:-127.0.0.1}"
  DB_PORT="${DB_PORT:-3306}"
  DB_USER="${DB_USER:-root}"
  DB_PASSWORD="${DB_PASSWORD:-}"
  DB_NAME="${DB_NAME:-tcb}"

  # URL-encode special characters in user and password
  DB_USER_ENCODED=$(printf '%s' "$DB_USER" | sed 's/%/%25/g; s/@/%40/g; s/:/%3A/g; s/\//%2F/g')
  DB_PASS_ENCODED=$(printf '%s' "$DB_PASSWORD" | sed 's/%/%25/g; s/@/%40/g; s/:/%3A/g; s/\//%2F/g; s/!/%21/g; s/#/%23/g; s/\$/%24/g; s/&/%26/g; s/\+/%2B/g; s/=/%3D/g')

  if [ -n "$DB_PASSWORD" ]; then
    export DATABASE_URL="mysql://${DB_USER_ENCODED}:${DB_PASS_ENCODED}@${DB_HOST}:${DB_PORT}/${DB_NAME}"
  else
    export DATABASE_URL="mysql://${DB_USER_ENCODED}@${DB_HOST}:${DB_PORT}/${DB_NAME}"
  fi
  echo "DATABASE_URL built: mysql://***:***@${DB_HOST}:${DB_PORT}/${DB_NAME}"
fi

# Run Prisma db push (create tables if not exist)
echo "Running Prisma db push..."
npx prisma db push --skip-generate 2>&1 || echo "Warning: prisma db push failed, tables may already exist"

echo "Starting Next.js server..."
exec node server.js
