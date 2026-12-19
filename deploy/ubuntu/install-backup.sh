#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
mountpoint -q /srv/storage
install -m0700 backup.sh verify-backup.sh verify-workspace.py /opt/hanoryx-cloud/runtime/
install -m0644 hanoryx-backup.{service,timer} /etc/systemd/system/
systemctl daemon-reload
systemctl start hanoryx-backup.service
systemctl enable --now hanoryx-backup.timer
systemctl list-timers hanoryx-backup.timer
