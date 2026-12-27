#!/bin/sh
set -eu
umask 077
while :; do
    target="/backups/clinic-$(date +%Y%m%d-%H%M%S).dump"
    pg_dump -Fc -f "$target.part"
    pg_restore --list "$target.part" >/dev/null
    mv "$target.part" "$target"
    echo "Saved $target"
    [ "$#" -eq 0 ] || exit 0
    sleep 82800
done
