#!/bin/bash
# Nightly copy of ReplyLive's data folder and its .env. Keeps the seven newest archives here, and sends one encrypted copy to Google Drive.
# Exits non-zero, and keeps the old copies, if anything fails.
# Setup, restore and the cron line: README, "Nightly backup".
set -euo pipefail
umask 077
# REPLYLIVE_DATA_DIR REPLYLIVE_BACKUP_FOLDER REPLYLIVE_AGE_RECIPIENT, then RCLONE_CONFIG_OFFSITE_* for the Drive remote
set -a; . "${REPLYLIVE_BACKUP_ENV:-$HOME/.replylive-backup.env}"; set +a
src="${REPLYLIVE_DATA_DIR:-/opt/replylive/data}"
dir="${REPLYLIVE_BACKUP_DIR:-$HOME/replylive-backups}"
folder="${REPLYLIVE_BACKUP_FOLDER:?set REPLYLIVE_BACKUP_FOLDER in the backup env file}"
mkdir -p "$dir"
file="$dir/replylive-$(date -u +%Y%m%dT%H%M%SZ).tar.gz"
finish() {
  code=$?
  rm -f "$file.part" "$file.age" "$file.list"
  [ "$code" -eq 0 ] || echo "the nightly backup failed; see replylive-backup.log on the server" >&2
}
trap finish EXIT
# The store and the settings, so a restore comes back complete: the data folder, plus .env next to it.
extra=()
if [ -f "$(dirname "$src")/.env" ]; then extra=(".env"); fi
tar -czf "$file.part" -C "$(dirname "$src")" "$(basename "$src")" ${extra[@]+"${extra[@]}"}
# Refuse to keep an archive that cannot be read back, that has no store in it, or that left the settings out.
# The listing goes to a file first: reading it through a pipe lets grep -q close the pipe early, and that looks like a bad archive.
tar -tzf "$file.part" > "$file.list"
grep -qx "$(basename "$src")/replylive.json" "$file.list" || { echo "archive has no replylive.json, not kept" >&2; exit 1; }
if [ ${#extra[@]} -gt 0 ]; then
  grep -qx '.env' "$file.list" || { echo "archive has no .env, not kept" >&2; exit 1; }
fi
rm -f "$file.list"
tar -xzOf "$file.part" "$(basename "$src")/replylive.json" | node -e '
let s = "";
process.stdin.on("data", (d) => { s += d; }).on("end", () => {
  const j = JSON.parse(s);
  const users = (j.users || []).length, events = (j.events || []).length;
  if (!users) throw new Error("no users in the store");
  console.log("read back: " + users + " users, " + events + " events");
});'
mv "$file.part" "$file"
size=$(du -h "$file" | cut -f1)
echo "$(date -u +%FT%TZ) saved $file ($size, data/ and ${#extra[@]} settings file)"
age --encrypt --recipient "${REPLYLIVE_AGE_RECIPIENT:?set it in the backup env file}" --output "$file.age" "$file"
# The key can only add files, so rclone must not look at the folder before or after. The upload carries a checksum the provider verifies.
rclone copyto --config /dev/null --no-check-dest --s3-no-check-bucket --s3-no-head "$file.age" "offsite:$folder/$(basename "$file").age"
# Seven copies: anything older than seven days goes, here and in Drive.
rclone delete --config /dev/null --min-age 7d --include 'replylive-*.tar.gz.age' "offsite:$folder"
find "$dir" -maxdepth 1 -name 'replylive-*.tar.gz' | sort -r | tail -n +8 | while read -r old; do rm -f -- "$old"; done
echo "$(date -u +%FT%TZ) sent $(basename "$file").age to $folder"
rclone lsf --config /dev/null "offsite:$folder" | grep -c 'replylive-.*\.tar\.gz\.age' || true
