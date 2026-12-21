"""Resolve once at onboarding. Future pushes cannot change host port or routing."""
import json
from pathlib import Path
import re
import subprocess
import sys


def validate(cfg):
    for name in [cfg["workflow"], cfg["binary"], cfg["artifact"], *cfg["assets"]]:
        if not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9._-]{0,99}", name):
            raise ValueError("Invalid release filename")
    if not re.fullmatch(r"[a-z0-9-]+\.hanoryx\.com", cfg["domain"]) or cfg["domain"] == "console.hanoryx.com":
        raise ValueError("Expected a dedicated app hostname")
    if not 1024 <= cfg["bind"] <= 65535 or not 1 <= cfg["upstream"] <= 65535:
        raise ValueError("Invalid port")
    if not cfg["health"] or not all(path.startswith("/") and isinstance(code, int)
                                    for path, code in cfg["health"].items()):
        raise ValueError("Expected HTTP health checks")
    for key, value in cfg["environment"].items():
        if not re.fullmatch("[A-Z_][A-Z0-9_]*", key) or not re.fullmatch("[a-zA-Z0-9_./:-]+", value):
            raise ValueError("Invalid environment")
    if not isinstance(cfg["arguments"], list) or not all(isinstance(a, str) for a in cfg["arguments"]):
        raise ValueError("Invalid arguments")


def register(repo, directory):
    profiles = json.loads(Path("apps.json").read_text())
    if repo in profiles:
        cfg = profiles[repo]
    else:
        raw = subprocess.check_output(["runuser", "-u", "adventnl", "--", "/usr/bin/gh", "api",
            "-H", "Accept: application/vnd.github.raw+json", f"repos/{repo}/contents/.hanoryx.json?ref=main"],
            cwd="/", timeout=60)
        cfg = json.loads(raw)
    if "readOnlyMcp" in cfg and (repo != "hanoryx-north/athenaeum_core" or cfg["readOnlyMcp"] != 7465):
        raise ValueError("Unsupported relay")
    validate(cfg)
    from sync import route
    route(cfg)
    target = directory / "profiles.json"
    previous = json.loads(target.read_text()) if target.exists() else {}
    for other, app in previous.items():
        if repo != other and (app["bind"] == cfg["bind"] or app["domain"] == cfg["domain"]):
            raise ValueError("Another subscription owns this route")
    previous[repo] = cfg
    tmp = target.with_suffix(".tmp")
    tmp.write_text(json.dumps(previous))
    tmp.chmod(0o644)
    tmp.replace(target)


if __name__ == "__main__":
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    register(sys.argv[1], Path(sys.argv[2]))
