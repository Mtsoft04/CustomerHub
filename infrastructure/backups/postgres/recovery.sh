#!/bin/sh
# Capture a PostgreSQL database and the related private upload volume.
set -eu
umask 077
image='postgres:18@sha256:64c8b0d31e4ab6ea665e8426ea406a94bf52de3c05b3a4a8bf713704eefa9328'

usage() {
  printf '%s\n' 'Usage: recovery.sh backup <postgres-container> <files-volume> <new-snapshot-directory> --quiesced' \
    '       recovery.sh restore-test <postgres-container> <empty-files-volume> <snapshot-directory>' >&2
  exit 2
}

fail() { printf '%s\n' "$1" >&2; exit 1; }
identifier() {
  case "$1" in ''|*[!a-zA-Z0-9_.-]*|-*) fail 'Invalid Docker identifier' ;; esac
}
[ "$#" -ge 4 ] || usage
mode=$1
database=$2
volume=$3
snapshot=$4
identifier "$database"
identifier "$volume"
docker inspect --type container "$database" >/dev/null
docker volume inspect "$volume" >/dev/null

# Current PostgreSQL tools run within the chosen container. Their arguments never contain a password.
psql_query() {
  docker exec "$database" sh -ec 'exec psql -XAt -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "$1"' sh "$1"
}

hashes() {
  for name in database.dump customer-files.tar; do
    digest=$(openssl dgst -sha256 -r "$name")
    printf '%s  %s\n' "${digest%% *}" "$name"
  done
}

case "$mode" in
  backup)
    [ "$#" -eq 5 ] && [ "$5" = --quiesced ] || usage
    [ ! -e "$snapshot" ] || fail 'Snapshot path already exists'
    parent=$(dirname "$snapshot")
    stage=$(mktemp -d "$parent/.customerhub-snapshot.XXXXXX")
    trap 'rm -f "$stage/database.dump" "$stage/customer-files.tar" "$stage/SHA256SUMS"; rmdir "$stage" 2>/dev/null || true' EXIT
    docker exec "$database" sh -ec 'exec pg_dump --format=custom --no-owner --no-privileges -U "$POSTGRES_USER" -d "$POSTGRES_DB"' > "$stage/database.dump"
    docker exec -i "$database" pg_restore --list < "$stage/database.dump" >/dev/null
    docker run --pull=never --rm --network none --read-only --mount "type=volume,source=$volume,target=/files,readonly" \
      "$image" tar -C /files -cf - . > "$stage/customer-files.tar"
    (cd "$stage" && hashes > SHA256SUMS)
    mv "$stage" "$snapshot"
    printf 'Verified archive and saved checksums in %s\n' "$snapshot"
    ;;
  restore-test)
    [ "$#" -eq 4 ] || usage
    [ -d "$snapshot" ] || fail 'Snapshot not found'
    case "$(psql_query 'SELECT current_database()')" in
      *_restore_test) ;;
      *) fail 'Restore requires a dedicated database ending in _restore_test' ;;
    esac
    [ "$(psql_query "SELECT count(*) FROM pg_class c JOIN pg_namespace n ON c.relnamespace=n.oid WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m','S')")" = 0 ] \
      || fail 'Restore requires an empty database'
    empty=$(docker run --pull=never --rm --network none --read-only --mount "type=volume,source=$volume,target=/files,readonly" \
      "$image" sh -ec 'find /files -mindepth 1 -maxdepth 1 -print -quit')
    [ -z "$empty" ] || fail 'Restore requires an empty private upload volume'
    (cd "$snapshot" && hashes | diff - SHA256SUMS) || fail 'Snapshot checksum mismatch'
    docker exec -i "$database" pg_restore --list < "$snapshot/database.dump" >/dev/null
    names=$(tar -tf "$snapshot/customer-files.tar")
    printf '%s\n' "$names" | awk '
      $0 == "./" { next }
      $0 !~ /^\.\/[a-f0-9-]+$/ || length($0) != 38 { exit 1 }
    ' || fail 'Upload archive contains an unexpected path'
    entries=$(tar -tvf "$snapshot/customer-files.tar")
    printf '%s\n' "$entries" | awk '
      $NF == "./" && substr($1,1,1) == "d" { next }
      substr($1,1,1) != "-" { exit 1 }
    ' || fail 'Upload archive contains an unexpected entry'
    docker exec -i "$database" sh -ec 'exec pg_restore --exit-on-error --single-transaction --no-owner --no-privileges -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < "$snapshot/database.dump"
    docker run --pull=never --rm -i --network none --read-only --mount "type=volume,source=$volume,target=/files" \
      "$image" tar -C /files -xpf - < "$snapshot/customer-files.tar"
    printf '%s\n' 'Restored into the isolated database and file volume. Validate application reads before accepting recovery.'
    ;;
  *) usage ;;
esac
