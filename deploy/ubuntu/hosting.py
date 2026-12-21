#!/usr/bin/python3 -I
"""One independently managed workload per project, run by rootless hx-runtime."""
import fcntl
import json
import os
import re
import subprocess
import sys
from pathlib import Path
from uuid import UUID


def run(*args):
    return subprocess.check_output(args, text=True, timeout=105).strip()


def pod(*args):
    return run("podman", *args)


def pull(image):
    pod("pull", "--quiet", image)
    return pod("image", "inspect", "--format", "{{.Id}}", image)


def install(image, port):
    if not re.fullmatch(r"(ghcr\.io|docker\.io)/[a-z0-9][a-z0-9._/-]{1,200}(:[\w.-]{1,128}|@sha256:[0-9a-f]{64})", image):
        raise ValueError("Expected a tagged image or digest")
    port = int(port)
    if not 0 <= port <= 65535:
        raise ValueError("Invalid container port")
    revision = pull(image)
    ports = ["-p", f"127.0.0.1::{port}"] if port else []
    old = name + "-previous"
    exists = subprocess.run(["podman", "container", "exists", name]).returncode
    if exists not in (0, 1):
        raise RuntimeError("Container store unavailable")
    if exists == 0:
        running = pod("inspect", "-f", "{{.State.Running}}", name) == "true"
        pod("stop", "-t", "5", name)
        pod("rename", name, old)
    try:
        pod("run", "-d", "--name", name, "--pull=never", "--restart=unless-stopped",
            "--security-opt=no-new-privileges", "--cap-drop=all", "--cap-add=NET_BIND_SERVICE", "--pids-limit=256",
            "--memory=512m", "--cpus=1", "--log-opt=max-size=10mb",
            "--label", "hx.source=" + image, "-v", name + "-data:/data",
            *ports, revision)
        if pod("inspect", "-f", "{{.State.Running}}", name) != "true":
            raise RuntimeError("Container exited")
    except Exception:
        pod("rm", "-f", "--ignore", "-v", name)
        if exists == 0:
            pod("rename", old, name)
            if running:
                pod("start", name)
        raise
    if exists == 0:
        pod("rm", "-v", old)


project, op, *params = sys.argv[1:]
name = "hx-app-" + str(UUID(project))
lock = open(name + ".lock", "a")
fcntl.flock(lock, fcntl.LOCK_EX)
config = Path("/etc/hanoryx-hosting")
if config.exists() and project == config.read_text().strip():
    print(run("sudo", "-n", "-u", "adventnl", "/opt/hanoryx-cloud/runtime/bridge.py", op))
    sys.exit()
if op == "install":
    install(*params)
elif op in ("start", "stop", "restart"):
    pod(op, name)
elif op not in ("status", "check"):
    sys.exit(1)
elif subprocess.run(["podman", "container", "exists", name]).returncode == 1:
    print("{}")
    sys.exit()

info = json.loads(pod("container", "inspect", "--size", name))[0]
source = info["Config"]["Labels"]["hx.source"]
ports = info["NetworkSettings"]["Ports"] or {}
volume = pod("volume", "inspect", "--format", "{{.Mountpoint}}", name + "-data")
size = run("podman", "unshare", "du", "-sb", volume).split()[0]
result = dict(name=source, version=info["Image"], state=info["State"]["Status"],
              deployed=info["Created"], started=info["State"]["StartedAt"],
              restarts=info["RestartCount"], bytes=int(size), writable=info.get("SizeRw"),
              port=next((p[0]["HostPort"] for p in ports.values() if p), None))
if op == "check":
    result["candidate"] = pull(source)
print(json.dumps(result))
