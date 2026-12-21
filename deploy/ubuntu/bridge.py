#!/usr/bin/python3 -I
"""Run as the existing Bridge owner. Never read the Bridge password or mailbox."""
from datetime import datetime, timezone
import json
import os
import socket
import subprocess
import sys
from pathlib import Path

unit = "task-set-proton-bridge.service"
os.chdir("/")
os.environ.clear()
os.environ.update(PATH="/usr/bin:/bin", XDG_RUNTIME_DIR=f"/run/user/{os.getuid()}")


def run(*args):
    return subprocess.check_output(args, text=True, timeout=40).strip()


def greeting(port, prefix):
    try:
        with socket.create_connection(("127.0.0.1", port), timeout=2) as sock:
            return sock.recv(512).startswith(prefix)
    except OSError:
        return False


command, = sys.argv[1:]
if command in ("start", "stop", "restart"):
    run("systemctl", "--user", command, unit)
elif command not in ("status", "check"):
    sys.exit(1)

props = dict(line.split("=", 1) for line in run(
    "systemctl", "--user", "show", unit,
    "-p", "ActiveState,ActiveEnterTimestamp,MemoryCurrent,NRestarts"
).splitlines())
root = Path.home() / ".local/share/task-set-proton"
package = "protonmail-bridge"
version = run("dpkg-query", "-W", "-f=${Version}", package)
result = dict(name="Proton Mail Bridge", version=version, state=props["ActiveState"],
              started=props["ActiveEnterTimestamp"], memory=props["MemoryCurrent"],
              restarts=props["NRestarts"], imap=greeting(1143, b"* OK"),
              smtp=greeting(1025, b"220"), files=sum(1 for f in root.rglob("*") if f.is_file()),
              bytes=int(run("du", "-sb", str(root)).split()[0]))
# dpkg replaces this file when unpacking a package. Expose its birth time
# as a deployment estimate, distinct from the service start time.
installed = int(run("stat", "-c", "%W", "/var/lib/dpkg/info/protonmail-bridge.list"))
if installed > 0:
    result["deployed"] = datetime.fromtimestamp(installed, timezone.utc).isoformat()
if command == "check":
    policy = run("apt-cache", "policy", package)
    result["candidate"] = next((s.split(": ", 1)[1] for s in policy.splitlines()
                                if "Candidate: " in s), "unknown")
print(json.dumps(result))
