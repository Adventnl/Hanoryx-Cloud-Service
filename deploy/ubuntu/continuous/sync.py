"""Owner-managed subscriptions. Only the runtime account handles archive contents."""
import hashlib
import json
from pathlib import Path
import pwd
import re
import subprocess
import sys
import uuid
import time

HERE = Path(__file__).resolve().parent


def route(cfg):
    unit = "hanoryx-cloud-tunnel"
    pid = subprocess.check_output(["systemctl", "show", "-p", "MainPID", "--value", unit], text=True).strip()
    if not int(pid):
        raise RuntimeError("Tunnel unavailable")
    line = subprocess.check_output(["journalctl", "-u", unit, "_PID=" + pid, "-o", "cat",
                                    "--grep=Updated to new configuration", "-n1"], text=True)
    raw = json.JSONDecoder().raw_decode(line.split("config=", 1)[1])[0]
    for rule in json.loads(raw)["ingress"]:
        if rule.get("hostname") == cfg["domain"] and rule["service"] == f'http://127.0.0.1:{cfg["bind"]}':
            access = rule.get("originRequest", {}).get("access", {})
            if cfg.get("readOnlyMcp") and not (
                access.get("required") is True and access.get("teamName") and access.get("audTag")
            ):
                raise RuntimeError("Wiki tunnel route does not validate Cloudflare Access")
            return
    raise RuntimeError("No matching Cloudflare tunnel route")


def publish(repo, state, sha="", run=None):
    # Keep only sanitized transitions, never GitHub response bodies or build logs.
    path = HERE / (hashlib.sha256(repo.encode()).hexdigest() + ".json")
    history = json.loads(path.read_text()) if path.exists() else []
    entry = dict(state=state, sha=sha, run=run, at=int(time.time()))
    if history and all(history[0][k] == entry[k] for k in ("state", "sha", "run")):
        return
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps([entry, *history[:19]]))
    tmp.chmod(0o644)
    tmp.replace(path)


def sync(repo):
    cfg = json.loads((HERE / "profiles.json").read_text())[repo]

    def gh(path):
        return subprocess.check_output(["runuser", "-u", "adventnl", "--", "/usr/bin/gh",
                                        "api", f"repos/{repo}/{path}"], timeout=90)

    try:
        runs = json.loads(gh(f'actions/workflows/{cfg["workflow"]}/runs?branch=main&event=push&per_page=1'))
        latest = runs["workflow_runs"][0]
    except Exception:
        publish(repo, "GitHub unavailable")
        raise
    sha = latest["head_sha"]
    if latest.get("status") in ("queued", "in_progress", "waiting", "pending"):
        publish(repo,"Building",sha,latest["id"])
        print("Waiting for main build", sha)
        return
    if latest["conclusion"] != "success" or not re.fullmatch("[a-f0-9]{40}", sha):
        publish(repo,"Build failed",sha,latest["id"])
        raise RuntimeError("Waiting for a successful main build")
    try:
        deploy(repo, cfg, latest, gh)
    except Exception:
        publish(repo, "Deployment failed", sha, latest["id"])
        raise
    publish(repo, "Current", sha, latest["id"])


def deploy(repo, cfg, latest, gh):
    sha = latest["head_sha"]
    key = uuid.uuid5(uuid.NAMESPACE_URL, "https://github.com/" + repo)
    result = subprocess.check_output(["/opt/hanoryx-cloud/current/bin/hanoryx-cloud", "--token-file",
                                      "/etc/hanoryx-cloud/owner-token", "--json", "create", cfg["name"],
                                      "--idempotency-key", str(key)])
    project = json.loads(result)["project"]["id"]
    uid = pwd.getpwnam("hx-runtime").pw_uid
    cmd = ["runuser", "-u", "hx-runtime", "--", "env", f"XDG_RUNTIME_DIR=/run/user/{uid}",
           "/usr/bin/python3", "-I", HERE / "deploy.py", repo, project, sha]
    check = subprocess.run(cmd + ["check"])
    if check.returncode != 10:
        check.check_returncode()
        return
    artifacts = json.loads(gh(f'actions/runs/{latest["id"]}/artifacts'))["artifacts"]
    item, = [a for a in artifacts if a["name"] == cfg["artifact"] + "-" + sha and not a["expired"]]
    if item["size_in_bytes"] > 128 << 20:
        raise ValueError("Oversized artifact")
    blob = gh(f'actions/artifacts/{item["id"]}/zip')
    if "sha256:" + hashlib.sha256(blob).hexdigest() != item["digest"]:
        raise ValueError("Artifact checksum mismatch")
    if json.loads(gh("commits/main"))["sha"] != sha:
        raise RuntimeError("main advanced, waiting for next poll")
    subprocess.run(cmd + ["apply"], input=blob, check=True)


if __name__ == "__main__":
    sync(sys.argv[1])
