#!/usr/bin/env bash
set -euo pipefail

# MasterAlp — Database Migration Helper
# Usage:
#   ./scripts/migrate.sh dev    — create + apply migration in development
#   ./scripts/migrate.sh deploy — apply pending migrations in production
#   ./scripts/migrate.sh status — show migration status
#   ./scripts/migrate.sh reset  — reset database and re-seed (development only)

COMMAND="${1:-help}"

case "$COMMAND" in
  dev)
    echo "Creating and applying migration..."
    npx prisma migrate dev --name "${2:-auto}"
    echo "Generating Prisma client..."
    npx prisma generate
    echo "Done."
    ;;
  deploy)
    echo "Applying pending migrations..."
    npx prisma migrate deploy
    echo "Generating Prisma client..."
    npx prisma generate
    echo "Done."
    ;;
  status)
    echo "Migration status:"
    npx prisma migrate status
    ;;
  reset)
    if [ "${NODE_ENV:-development}" = "production" ]; then
      echo "ERROR: Cannot reset database in production."
      exit 1
    fi
    echo "Resetting database..."
    npx prisma migrate reset --force
    echo "Seeding..."
    npx tsx prisma/seed.ts
    echo "Done."
    ;;
  help|*)
    echo "MasterAlp Database Migration Helper"
    echo ""
    echo "Usage: ./scripts/migrate.sh <command> [args]"
    echo ""
    echo "Commands:"
    echo "  dev [name]  Create and apply a new migration (development)"
    echo "  deploy      Apply pending migrations (production)"
    echo "  status      Show current migration status"
    echo "  reset       Reset database and re-seed (development only)"
    ;;
esac
