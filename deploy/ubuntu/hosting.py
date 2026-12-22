#!/usr/bin/python3 -I
"""One independently managed container per resource, run by rootless hx-runtime."""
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
from uuid import UUID, uuid4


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


def imported_image(name, image):
    return re.fullmatch(r"localhost/hx-import-[0-9a-f-]{36}:[0-9a-f]{40}", image) and (
        image.split(":", 1)[0] == "localhost/hx-import-" + name.removeprefix("hx-app-")
    )


def plan(image, port, raw, *, built=False, imported=False):
    if built:
        if not re.fullmatch(r"localhost/hx-app-[0-9a-f-]{36}:[0-9a-f]{40}", image):
            raise ValueError("Invalid local build")
    elif not imported and not re.fullmatch(r"(ghcr\.io|docker\.io)/[a-z0-9][a-z0-9._/-]{1,200}(:[\w.-]{1,128}|@sha256:[0-9a-f]{64})", image):
        raise ValueError("Expected a tagged image or digest")
    cfg = json.loads(raw) if raw else dict(kind="service", memory=512, ports=[],
                                         mount="/data", repository="", secrets=[])
    kind = cfg["kind"]
    if kind not in ("web", "worker", "service"):
        raise ValueError("Invalid workload")
    if cfg["memory"] not in (256, 512, 1024, 2048):
        raise ValueError("Invalid memory")
    if (cfg.get("cpu", 1) not in (1, 2, 4) or cfg.get("grace", 5) not in (5, 10, 20, 30)
            or cfg.get("restart", "unless-stopped") not in ("unless-stopped", "on-failure", "no")):
        raise ValueError("Invalid runtime policy")
    if cfg.get("probePath") and (not port or not re.fullmatch(r"/[a-zA-Z0-9_./-]{0,159}", cfg["probePath"])):
        raise ValueError("Readiness requires a private HTTP listener and path")
    if cfg["repository"] and not re.fullmatch(r'[a-z0-9-]{1,39}/[a-z0-9_.-]{1,100}', cfg["repository"]):
        raise ValueError("Invalid repository")
    targets = [target for _, target in volumes("resource", cfg)]
    if len(set(targets)) != len(targets) or any(
            not re.fullmatch(r'(/[a-zA-Z0-9_-]+){1,6}', t) or len(t) > 160 for t in targets):
        raise ValueError("Invalid volume")
    udp = cfg.get("udp", [])
    if (len(set(udp)) != len(udp) or any(not 1 <= p <= 65535 for p in udp)
            or (kind == "worker" and udp)):
        raise ValueError("Invalid UDP listeners")
    ports = ([port] if port else []) + cfg["ports"]
    if (not 0 <= port <= 65535 or len(ports) + len(udp) > 10 or len(set(ports)) != len(ports)
            or any(not 1 <= p <= 65535 for p in ports)
            or (kind == 'worker' and ports) or (kind == 'web' and not port)):
        raise ValueError("Invalid private ports")
    if len(cfg["secrets"]) > 24 or any(not re.fullmatch("[A-Z_][A-Z0-9_]{0,47}", key)
                                        or key == 'SITE_PASSWORD' for key in cfg["secrets"]):
        raise ValueError("Invalid environment")
    return cfg, ports


def volumes(name, cfg):
    result = [(name + "-data", cfg["mount"])]
    if cfg.get("configMount"):
        result.append((name + "-config", cfg["configMount"]))
    return result


def adopt(cfg):
    """Translate legacy labels without changing the running container."""
    if cfg["kind"] == "stalwart":
        return dict(cfg, kind="web", configMount="/etc/stalwart", chown=True,
                    probePath="/healthz/live", setupFile="config.json")
    if cfg["kind"] == "mail":
        return dict(cfg, kind="service")
    return cfg


def inspect_container(name):
    code = subprocess.run(["podman", "container", "exists", name]).returncode
    if code == 1:
        return None
    if code != 0:
        raise RuntimeError("Container store unavailable")
    return json.loads(pod("container", "inspect", name))[0]


def checkpoint(name, record):
    path = Path(name + ".cutover")
    tmp = path.with_suffix(".pending")
    with tmp.open("w") as handle:
        json.dump(record, handle)
        handle.flush()
        os.fsync(handle.fileno())
    tmp.replace(path)


def recover(name):
    """Called under the workload lock. Never remove an unrelated container."""
    path = Path(name + ".cutover")
    if not path.exists():
        return
    record = json.loads(path.read_text())
    old = name + "-previous"
    live, backup = inspect_container(name), inspect_container(old)
    if backup and backup["Id"] != record["previous"]:
        raise RuntimeError("Unexpected recovery container")
    candidate = live and live["Config"]["Labels"].get("hx.cutover") == record["token"]
    if record["accepted"]:
        if not candidate:
            raise RuntimeError("Active container changed during cleanup")
        if backup:
            pod("rm", "-v", old)
    else:
        previous = backup or (live if live and live["Id"] == record["previous"] else None)
        if record["previous"] and not previous:
            raise RuntimeError("Previous container missing")
        if candidate:
            pod("rm", "-f", "-v", name)
        elif live and live != previous:
            raise RuntimeError("Unrecognized active container")
        if backup:
            pod("rename", old, name)
        if previous and record["running"] and not previous["State"]["Running"]:
            pod("start", name)
    path.unlink()


def http_ready(port, path):
    conn = http.client.HTTPConnection("127.0.0.1", int(port), timeout=2)
    try:
        conn.request("GET", path)
        return conn.getresponse().status == 200
    except (http.client.HTTPException, OSError):
        return False
    finally:
        conn.close()


class ReadinessFailure(RuntimeError):
    pass


def ready(name, cfg):
    deadline = time.monotonic() + 25
    while time.monotonic() < deadline:
        time.sleep(1)
        info = inspect_container(name)
        if not info or not info["State"]["Running"]:
            raise ReadinessFailure("Container exited")
        health = (info["State"].get("Health") or {}).get("Status")
        if health == "unhealthy":
            raise ReadinessFailure("Image health check failed")
        if health == "starting":
            continue
        if cfg.get("probePath"):
            ports = info["NetworkSettings"]["Ports"] or {}
            mapping = ports.get(str(cfg["ports"][0]) + "/tcp")
            if not mapping or not http_ready(mapping[0]["HostPort"], cfg["probePath"]):
                continue
        return
    raise ReadinessFailure("Container readiness deadline exceeded")


def install(name, image, port, raw=None, *, local=None, bind=None, probe=None, pinned=None):
    cfg, ports = plan(image, int(port), raw, built=bool(local), imported=bool(pinned and imported_image(name, image)))
    recover(name)
    old = name + "-previous"
    previous = inspect_container(name)
    previous_id = previous["Id"] if previous else ""
    if cfg.pop("expected", "") != previous_id:
        sys.exit(3)
    if inspect_container(old):
        raise RuntimeError("Unresolved previous deployment")
    mappings = {}
    if previous:
        labels = previous["Config"]["Labels"]
        if not local and json.loads(labels.get("hx.config", "{}")).get("recipe"):
            raise ValueError("Use the owning continuous deployment subscription")
        mappings = previous["NetworkSettings"]["Ports"] or {}
        prior = adopt(json.loads(labels.get("hx.config", '{"kind":"service"}')))
        if prior.get("setupFile") and prior.get("configMount")==cfg.get("configMount"):
            cfg["setupFile"] = prior["setupFile"]

    def retained(port, protocol):
        mapping = mappings.get(f"{port}/{protocol}")
        return mapping[0]["HostPort"] if mapping and mapping[0].get("HostIp", mapping[0].get("HostIP")) == "127.0.0.1" else ""

    flags, env = [], ""
    for key in cfg["secrets"]:
        value = os.environ["HX_BIND_" + key]
        if "\n" in value or "\r" in value:
            raise ValueError("Use single-line values")
        env += key + "=" + value + "\n"
    if env:
        flags.extend(["--env-file", "/dev/stdin"])
    for p in ports:
        host_port = bind[p] if isinstance(bind, dict) else bind or retained(p, "tcp")
        flags.extend(["-p", f"127.0.0.1:{host_port or ''}:{p}"])
    for p in cfg.get("udp", []):
        flags.extend(["-p", f"127.0.0.1:{retained(p, 'udp')}:{p}/udp"])
    for volume, target in volumes(name, cfg):
        flags.extend(["-v", f"{volume}:{target}" + (":U" if cfg.get("chown") else "")])
    cfg["ports"] = ports
    revision = local or pinned or pull(image)
    if pinned and pod("image", "inspect", "--format", "{{.Id}}", pinned) != pinned:
        raise ValueError("Planned image missing")
    record = dict(token=str(uuid4()), previous=previous_id, accepted=False,
                  running=bool(previous and previous["State"]["Running"]))
    checkpoint(name, record)
    try:
        if previous:
            if record["running"]:
                pod("stop", "-t", str(cfg.get("grace", 5)), name)
            pod("rename", name, old)
        pod("run", "-d", "--name", name, "--pull=never", "--restart=" + cfg.get("restart", "unless-stopped"),
            "--stop-timeout=" + str(cfg.get("grace", 5)), "--label", "hx.cutover=" + record["token"],
            "--security-opt=no-new-privileges", "--cap-drop=all", "--cap-add=NET_BIND_SERVICE", "--pids-limit=256",
            f'--memory={cfg["memory"]}m', "--cpus=" + str(cfg.get("cpu", 1)), "--log-opt=max-size=10mb",
            "--label", "hx.source=" + image, "--label", "hx.config=" + json.dumps(cfg),
            *flags, revision, input=env)
        if probe:
            probe()
        ready(name, cfg)
        checkpoint(name, dict(record, accepted=True))
    finally:
        recover(name)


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
    mapped = {int(key.split('/')[0]): p[0]["HostPort"] for key, p in ports.items()
              if p and key.endswith("/tcp")}
    cfg = json.loads(labels["hx.config"]) if "hx.config" in labels else dict(
        kind="service", memory=512, ports=list(mapped), mount="/data", repository="", secrets=[])
    cfg = adopt(cfg)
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
    result["datagrams"] = [dict(internal=p, host=(ports.get(f"{p}/udp") or [{}])[0].get("HostPort"))
                           for p in cfg.get("udp", [])]
    if cfg.get("setupFile") and cfg.get("configMount"):
        config = pod("volume", "inspect", "--format", "{{.Mountpoint}}", name + "-config")
        result["setup"] = subprocess.run(["podman", "unshare", "test", "-f",
                                          config + "/" + cfg["setupFile"]]).returncode == 1
    if cfg.get("probePath") and cfg["ports"]:
        primary = mapped.get(cfg["ports"][0])
        if primary and result["state"] == "running":
            result["health"] = "healthy" if http_ready(primary, cfg["probePath"]) else "unhealthy"
    if cfg.get("recipe"):
        record = hashlib.sha256(cfg["repository"].encode()).hexdigest() + ".json"
        history = Path(__file__).resolve().parent / "continuous" / record
        if history.exists():
            result["builds"] = json.loads(history.read_text())
    if cfg.get("recipe") and 8081 in mapped and result["state"] == "running":
        try:
            traffic = json.loads(pod("exec", name, "head", "-c", "32768", "/tmp/hx-traffic", stderr=subprocess.DEVNULL))
            result["traffic"] = traffic
        except (ValueError, subprocess.SubprocessError):
            pass
    if op == "check":
        if cfg.get("recipe"):
            result["candidate"] = info["Image"]
        elif imported_image(name, source):
            result["candidate"] = pod("image", "inspect", "--format", "{{.Id}}", source)
        else:
            result["candidate"] = pull(source)
    return result


def log_events(raw):
    # Arbitrary application messages can contain generated passwords. Retain
    # only Podman timestamps and a fixed vocabulary of recognized severities.
    events = []
    for line in raw.splitlines()[-100:]:
        stamp, _, body = line.partition(" ")
        if not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9:.+-]{8,32}Z?", stamp):
            continue
        level = "unknown"
        try:
            row = json.loads(body)
            if isinstance(row, dict):
                level = str(row.get("level", "")).lower()
        except (ValueError, RecursionError):
            match = re.match(r"^\[?([a-zA-Z]+)\b", body)
            if match:
                level = match[1].lower()
        if level not in ("trace", "debug", "info", "warn", "warning", "error", "fatal"):
            level = "unknown"
        events.append(dict(at=stamp, level=level))
    return events


def main(project, op, *params):
    name = "hx-app-" + str(UUID(project))
    lock = open(name + ".lock", "a")
    fcntl.flock(lock, fcntl.LOCK_EX)
    config = Path("/etc/hanoryx-hosting")
    if config.exists() and project == config.read_text().strip():
        if op not in ("status", "check", "start", "stop", "restart"):
            raise ValueError("Read or control this external service through its approved actions")
        print(run("sudo", "-n", "-u", "adventnl", "/opt/hanoryx-cloud/runtime/bridge.py", op))
        return
    recover(name)
    if op == "recover":
        return
    if op == "logs":
        raw = pod("logs", "--timestamps", "--tail", "100", name, stderr=subprocess.STDOUT)
        print(json.dumps(log_events(raw)))
        return
    if op == "resolve":
        image, port, raw = params
        imported = imported_image(name, image)
        cfg, _ = plan(image, int(port), raw, imported=imported)
        current = inspect_container(name)
        if cfg.get("expected", "") != (current["Id"] if current else ""):
            sys.exit(3)
        if current and json.loads(current["Config"]["Labels"].get("hx.config", "{}")).get("recipe"):
            sys.exit(5)
        artifact = pod("image", "inspect", "--format", "{{.Id}}", image) if imported else pull(image)
        print(json.dumps({"artifact": artifact}))
        return
    if op == "apply":
        image, port, raw, pinned = params
        if not re.fullmatch(r"(sha256:)?[a-f0-9]{64}", pinned):
            raise ValueError("Invalid image ID")
        install(name, image, port, raw, pinned=pinned)
    elif op in ("start", "stop", "restart"):
        pod(op, name)
    elif op not in ("status", "check"):
        sys.exit(1)
    elif subprocess.run(["podman", "container", "exists", name]).returncode == 1:
        print("{}")
        return
    print(json.dumps(status(name, op)))


if __name__ == "__main__":
    try:
        main(*sys.argv[1:])
    except ReadinessFailure:
        sys.exit(6)
    except ValueError:
        sys.exit(7)
