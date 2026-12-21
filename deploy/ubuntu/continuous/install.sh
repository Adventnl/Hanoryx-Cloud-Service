#!/bin/bash
set -euo pipefail
repo=$1
base=/opt/hanoryx-cloud/runtime
cd "$(dirname "$0")"
[[ $repo =~ ^[a-z0-9-]+/[a-z0-9_.-]+$ ]]
exec 9>/run/lock/hx-onboard.lock
flock 9
install -d -m755 "$base/continuous"
python3 -IB profile.py "$repo" "$base/continuous"
install -m755 ../hosting.py "$base/"
install -m644 apps.json serve.cjs wiki.cjs deploy.py sync.py "$base/continuous/"
unit=hx-sync-$(systemd-escape "$repo")
cat > "/etc/systemd/system/$unit.service" <<EOF
[Unit]
Description=Sync $repo from GitHub Actions
After=network-online.target hanoryx-cloud-tunnel.service
[Service]
Type=oneshot
TimeoutStartSec=15min
ExecStart=/usr/bin/python3 -I $base/continuous/sync.py $repo
EOF
cat > "/etc/systemd/system/$unit.timer" <<EOF
[Timer]
OnBootSec=90s
OnUnitInactiveSec=2min
AccuracySec=10s
[Install]
WantedBy=timers.target
EOF
systemctl daemon-reload
systemctl enable --now "$unit.timer"
systemctl start "$unit.service" || { journalctl -u "$unit.service" -n35 --no-pager; exit 1; }
journalctl -u "$unit.service" -n5 --no-pager
