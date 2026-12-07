#!/bin/sh
# Copy the WeRead WAF app and scriptlet onto a mounted Kindle.
# Usage: ./deploy.sh [mount-point]
# Without an argument, common macOS/Linux mount points are probed.
set -eu

HERE=$(cd "$(dirname "$0")" && pwd)
ROOT=$(dirname "$HERE")

MNT=${1:-}
if [ -z "$MNT" ]; then
    for c in /Volumes/Kindle /media/*/Kindle /run/media/*/Kindle; do
        if [ -d "$c/documents" ] && [ -d "$c/extensions" ]; then
            MNT=$c
            break
        fi
    done
fi
if [ -z "$MNT" ] || [ ! -d "$MNT/documents" ] || [ ! -d "$MNT/extensions" ]; then
    echo "error: Kindle not found; pass its mount point as the first argument" >&2
    exit 1
fi

mkdir -p "$MNT/extensions/wereadapp"
cp -R "$ROOT/assets/wereadapp/." "$MNT/extensions/wereadapp/"
cp "$ROOT/assets/scriptlet/微信读书.sh" "$MNT/documents/微信读书.sh"

echo "installed to $MNT"
echo "files:"
ls -l "$MNT/extensions/wereadapp" | head -n 10
ls -l "$MNT/documents/微信读书.sh"
echo "now eject safely, then open 微信读书 from the Kindle home screen"
