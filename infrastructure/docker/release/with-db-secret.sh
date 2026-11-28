#!/bin/sh
set -eu
if [ -z "${DATABASE_URL_FILE:-}" ] || [ ! -r "$DATABASE_URL_FILE" ]; then
  printf '%s\n' 'A readable DATABASE_URL_FILE is required.' >&2
  exit 1
fi
DATABASE_URL=$(cat "$DATABASE_URL_FILE")
if [ -z "$DATABASE_URL" ]; then
  printf '%s\n' 'DATABASE_URL_FILE is empty.' >&2
  exit 1
fi
export DATABASE_URL
exec "$@"
