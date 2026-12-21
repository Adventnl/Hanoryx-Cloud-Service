"""Consume a verified Actions artifact as hx-runtime, never as root."""
import fcntl
import hashlib
import http.client
import io
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tarfile
import tempfile
import time
import zipfile
from uuid import UUID

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import hosting


def unpack(blob, cfg, sha, stage):
    with zipfile.ZipFile(io.BytesIO(blob)) as outer:
        item = outer.getinfo(cfg["artifact"] + ".tar.gz")
        if item.file_size > 128 << 20:
            raise ValueError("Oversized archive")
        with tarfile.open(fileobj=outer.open(item), mode="r|gz") as archive:
            required = {cfg["binary"], "REVISION", *cfg["assets"]}
            for member in archive:
                if member.name not in required or not member.isfile() or not 0 < member.size <= 64 << 20:
                    raise ValueError("Unexpected release entry")
                required.remove(member.name)
                target = stage / member.name
                target.write_bytes(archive.extractfile(member).read())
                target.chmod(0o755 if member.name == cfg["binary"] else 0o644)
            if required or (stage / "REVISION").read_text().strip() != sha:
                raise ValueError("Incomplete or mismatched release")


def healthy(cfg):
    for _ in range(15):
        try:
            for path, expected in cfg["health"].items():
                conn = http.client.HTTPConnection("127.0.0.1", cfg["bind"], timeout=2)
                try:
                    conn.request("GET", path, headers={"Host": cfg["domain"]})
                    if conn.getresponse().status != expected:
                        break
                finally:
                    conn.close()
            else:
                if cfg.get("readOnlyMcp"):
                    conn = http.client.HTTPConnection("127.0.0.1", cfg["readOnlyMcp"], timeout=2)
                    try:
                        conn.request("POST", "/mcp", "{}")
                        if conn.getresponse().status != 401:
                            raise RuntimeError("MCP authentication check failed")
                    finally:
                        conn.close()
                return
        except (OSError, http.client.HTTPException):
            pass
        time.sleep(1)
    raise RuntimeError("Origin health checks failed")


def deploy(repo, project, sha):
    cfg = json.loads((HERE / "profiles.json").read_text())[repo]
    name = "hx-app-" + str(UUID(project))
    image = "localhost/" + name + ":" + sha
    os.chdir(Path.home() / "state")
    lock = open(name + ".lock", "a")
    fcntl.flock(lock, fcntl.LOCK_EX)
    wiki = cfg.get("readOnlyMcp")
    files = ["serve.cjs"] + (["wiki.cjs"] if wiki else [])
    digest = hashlib.sha256(json.dumps(cfg, sort_keys=True).encode())
    for file in files:
        digest.update((HERE / file).read_bytes())
    expected = ""
    if subprocess.run(["podman", "container", "exists", name]).returncode == 0:
        info = json.loads(hosting.pod("container", "inspect", name))[0]
        labels = info["Config"]["Labels"]
        if json.loads(labels["hx.config"])["repository"] != repo:
            raise RuntimeError("Project has another workload")
        if labels["hx.source"] == image and json.loads(labels["hx.config"]).get("recipe") == digest.hexdigest():
            print("Current", image)
            return
        expected = info["Id"]
    if sys.argv[-1] == "check":
        sys.exit(10)
    with tempfile.TemporaryDirectory() as tmp:
        stage = Path(tmp)
        unpack(sys.stdin.buffer.read(), cfg, sha, stage)
        for file in files:
            shutil.copyfile(HERE / file, stage / file)
        entry = ["node", "serve.cjs", str(cfg["upstream"]), "./" + cfg["binary"], *cfg["arguments"]]
        env = "".join(f"ENV {k}={v}\n" for k, v in cfg["environment"].items())
        if wiki:
            env += "ENV HX_WIKI_RELAY=" + cfg["domain"] + "\n"
        (stage / "Containerfile").write_text(
            "FROM docker.io/library/node:22-bookworm-slim\nWORKDIR /app\nCOPY . .\n"
            + env + "ENTRYPOINT " + json.dumps(entry) + "\n")
        subprocess.run(["podman", "build", "--network=none", "-t", image, tmp], check=True, timeout=480)
    revision = hosting.pod("image", "inspect", "-f", "{{.Id}}", image)
    plan = dict(kind="web", repository=repo, ports=[8081] if wiki else [],
                domain=cfg["domain"], recipe=digest.hexdigest(), memory=512, mount="/data",
                secrets=[], expected=expected)
    hosting.install(name, image, 8080, json.dumps(plan), local=revision,
                    bind={8080:cfg["bind"],8081:wiki}, probe=lambda: healthy(cfg))
    print("Deployed", image, cfg["domain"])


if __name__ == "__main__":
    deploy(*sys.argv[1:4])
