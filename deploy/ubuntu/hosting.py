#!/usr/bin/python3 -I
"""One independently managed workload per project, run by rootless hx-runtime."""
import fcntl
import hashlib
import http.client
import json
import os
import re
import socket
import subprocess
import sys
import time
from pathlib import Path
from uuid import UUID


def run(*args, **kwargs):
    return subprocess.check_output(args, text=True, timeout=85, **kwargs).strip()


def pod(*args, **kwargs):
    return run("podman", *args, **kwargs)


def pull(image):
    try:
        pod("pull", "--quiet", image)
        return pod("image", "inspect", "--format", "{{.Id}}", image)
    except (subprocess.CalledProcessError, subprocess.TimeoutExpired):
        sys.exit(4)


def plan(image, port, raw, *, built=False):
    if built:
        if not re.fullmatch(r"localhost/hx-app-[0-9a-f-]{36}:[0-9a-f]{40}", image):
            raise ValueError("Invalid local build")
    elif not re.fullmatch(r"(ghcr\.io|docker\.io)/[a-z0-9][a-z0-9._/-]{1,200}(:[\w.-]{1,128}|@sha256:[0-9a-f]{64})", image):
        raise ValueError("Expected a tagged image or digest")
    stalwart = image.startswith(("docker.io/stalwartlabs/stalwart:", "docker.io/stalwartlabs/stalwart@"))
    cfg = json.loads(raw) if raw else dict(kind="stalwart" if stalwart else "service",
                                         memory=1024 if stalwart else 512, ports=[],
                                         mount="/data", repository="", secrets=[])
    kind = cfg["kind"]
    if kind not in ("web", "worker", "service", "mail", "stalwart") or stalwart != (kind == "stalwart"):
        raise ValueError("Invalid workload")
    if cfg["memory"] not in (256, 512, 1024, 2048) or (stalwart and cfg["memory"] < 1024):
        raise ValueError("Invalid memory")
    if cfg["repository"] and not re.fullmatch(r'[a-z0-9-]{1,39}/[a-z0-9_.-]{1,100}', cfg["repository"]):
        raise ValueError("Invalid repository")
    if not re.fullmatch(r'(/[a-zA-Z0-9_-]+){1,6}', cfg['mount']) or len(cfg["mount"]) > 160:
        raise ValueError("Invalid volume")
    if stalwart:
        port = 8080
        cfg['mount'] = '/var/lib/stalwart'
    ports = ([port] if port else []) + cfg["ports"]
    if (not 0 <= port <= 65535 or len(ports) > 10 or len(set(ports)) != len(ports)
            or any(not 1 <= p <= 65535 for p in ports)
            or (kind == 'worker' and ports) or (kind == 'web' and not port)):
        raise ValueError("Invalid private ports")
    if len(cfg["secrets"]) > 24 or any(not re.fullmatch("[A-Z_][A-Z0-9_]{0,47}", key)
                                        or key == 'SITE_PASSWORD' for key in cfg["secrets"]):
        raise ValueError("Invalid environment")
    return cfg, ports


def volumes(name, cfg):
    result = [(name + "-data", cfg["mount"])]
    if cfg["kind"] == "stalwart":
        result.append((name + "-config", "/etc/stalwart"))
    return result


def install(name, image, port, raw=None, *, local=None, bind=None, probe=None):
    cfg, ports = plan(image, int(port), raw, built=bool(local))
    old = name + "-previous"
    exists = subprocess.run(["podman", "container", "exists", name]).returncode
    if exists not in (0, 1):
        raise RuntimeError("Container store unavailable")
    if "expected" in cfg and cfg.pop("expected") != (pod("inspect", "-f", "{{.Id}}", name) if exists == 0 else ""):
        sys.exit(3)
    flags, env = [], ""
    for key in cfg["secrets"]:
        value = os.environ["HX_BIND_" + key]
        if "\n" in value or "\r" in value:
            raise ValueError("Use single-line values")
        env += key + "=" + value + "\n"
    if env:
        flags.extend(["--env-file", "/dev/stdin"])
    for p in ports:
        host_port = bind[p] if isinstance(bind, dict) else bind
        flags.extend(["-p", f"127.0.0.1:{host_port or ''}:{p}"])
    for volume, target in volumes(name, cfg):
        flags.extend(["-v", f"{volume}:{target}" + (":U" if cfg["kind"] == "stalwart" else "")])
    cfg["ports"] = ports
    revision = local or pull(image)
    if exists == 0:
        running = pod("inspect", "-f", "{{.State.Running}}", name) == "true"
        pod("stop", "-t", "5", name)
        try:
            pod("rename", name, old)
        except Exception:
            if running:
                pod("start", name)
            raise
    try:
        pod("run", "-d", "--name", name, "--pull=never", "--restart=unless-stopped",
            "--security-opt=no-new-privileges", "--cap-drop=all", "--cap-add=NET_BIND_SERVICE", "--pids-limit=256",
            f'--memory={cfg["memory"]}m', "--cpus=1", "--log-opt=max-size=10mb",
            "--label", "hx.source=" + image, "--label", "hx.config=" + json.dumps(cfg),
            *flags, revision, input=env)
        if probe:
            probe()
        else:
            time.sleep(1)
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


def listening(port):
    try:
        with socket.create_connection(("127.0.0.1", int(port)), timeout=1):
            return True
    except OSError:
        return False


def status(name, op):
    info = json.loads(pod("container", "inspect", "--size", name))[0]
    labels = info["Config"]["Labels"]
    source = labels["hx.source"]
    ports = info["NetworkSettings"]["Ports"] or {}
    mapped = {int(key.split('/')[0]): p[0]["HostPort"] for key, p in ports.items() if p}
    cfg = json.loads(labels["hx.config"]) if "hx.config" in labels else dict(
        kind="service", memory=512, ports=list(mapped), mount="/data", repository="", secrets=[])
    mounts = []
    for volume, target in volumes(name, cfg):
        path = pod("volume", "inspect", "--format", "{{.Mountpoint}}", volume)
        size = run("podman", "unshare", "du", "-sb", path).split()[0]
        mounts.append(dict(path=target, bytes=int(size)))
    endpoints = [dict(internal=p, host=mapped.get(p), listening=bool(mapped.get(p) and listening(mapped[p])))
                 for p in cfg["ports"]]
    result = dict(name=source, version=info["Image"], state=info["State"]["Status"],
                  deployed=info["Created"], started=info["State"]["StartedAt"],
                  restarts=info["RestartCount"], bytes=sum(m["bytes"] for m in mounts),
                  writable=info.get("SizeRw"), mounts=mounts, endpoints=endpoints,
                  config=cfg, id=info["Id"], health=(info["State"].get("Health") or {}).get("Status"),
                  port=endpoints[0]["host"] if endpoints else None)
    if cfg["kind"] == "stalwart":
        config = pod("volume", "inspect", "--format", "{{.Mountpoint}}", name + "-config")
        result["setup"] = subprocess.run(["podman", "unshare", "test", "-f",
                                          config + "/config.json"]).returncode == 1
        if mapped.get(8080) and result["state"] == "running":
            probe = http.client.HTTPConnection("127.0.0.1", int(mapped[8080]), timeout=2)
            try:
                probe.request("GET", "/healthz/live")
                result["health"] = "healthy" if probe.getresponse().status == 200 else "unhealthy"
            except (http.client.HTTPException, OSError):
                result["health"] = "unhealthy"
            finally:
                probe.close()
    if source.startswith("localhost/") and cfg.get("recipe"):
        record = hashlib.sha256(cfg["repository"].encode()).hexdigest() + ".json"
        history = Path(__file__).resolve().parent / "continuous" / record
        if history.exists():
            result["builds"] = json.loads(history.read_text())
    if source.startswith("localhost/") and cfg.get("recipe") and 8081 in mapped and result["state"] == "running":
        try:
            traffic = json.loads(pod("exec", name, "head", "-c", "32768", "/tmp/hx-traffic", stderr=subprocess.DEVNULL))
            result["traffic"] = traffic
        except (ValueError, subprocess.SubprocessError):
            pass
    if op == "check":
        result["candidate"] = info["Image"] if source.startswith("localhost/") else pull(source)
    return result


def main(project, op, *params):
    name = "hx-app-" + str(UUID(project))
    lock = open(name + ".lock", "a")
    fcntl.flock(lock, fcntl.LOCK_EX)
    config = Path("/etc/hanoryx-hosting")
    if config.exists() and project == config.read_text().strip():
        print(run("sudo", "-n", "-u", "adventnl", "/opt/hanoryx-cloud/runtime/bridge.py", op))
        return
    if op == "install":
        install(name, *params)
    elif op in ("start", "stop", "restart"):
        pod(op, name)
    elif op not in ("status", "check"):
        sys.exit(1)
    elif subprocess.run(["podman", "container", "exists", name]).returncode == 1:
        print("{}")
        return
    print(json.dumps(status(name, op)))


if __name__ == "__main__":
    main(*sys.argv[1:])
