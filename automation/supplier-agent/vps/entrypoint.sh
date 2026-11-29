#!/bin/bash
set -euo pipefail
umask 077
mkdir -p /data/profile /data/reports /tmp/home
export XAUTHORITY=/tmp/labgold.Xauthority
touch "$XAUTHORITY"
xauth -f "$XAUTHORITY" add :99 . "$(mcookie)"
Xvfb :99 -screen 0 1280x900x24 -nolisten tcp -auth "$XAUTHORITY" >/tmp/xvfb.log 2>&1 &
for attempt in $(seq 1 100); do test -S /tmp/.X11-unix/X99 && break; sleep 0.1; done
x11vnc -display :99 -auth "$XAUTHORITY" -forever -shared -localhost -rfbport 5900 -nopw -quiet -o /tmp/x11vnc.log &
exec node /app/src/vps-runtime.mjs
