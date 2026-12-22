#!/usr/bin/env python3
"""Test-only stateful Podman substitute. No images or processes run."""
import hashlib
import json
import sys
import uuid
from pathlib import Path

command, *args = sys.argv[1:]
path = Path("simulated-containers")
store = json.loads(path.read_text()) if path.exists() else {}
name = args[-1] if args else ""
if command == "version":
    print("simulated")
elif command == "container":
    if args[0] == "exists":
        sys.exit(0 if name in store else 1)
    print(json.dumps([store[name]]))
elif command == "image":
    print(hashlib.sha256(name.encode()).hexdigest() if "/" in name else name)
elif command == "pull":
    pass
elif command == "run":
    labels = dict(args[n+1].split("=", 1) for n,a in enumerate(args) if a == "--label")
    key = args[args.index("--name")+1]
    if "--env-file" in args:
        assert sys.stdin.read().startswith("API_KEY=")
    assert "--pull=never" in args
    assert len(name) == 64
    store[key] = dict(Id=uuid.uuid4().hex, Config=dict(Labels=labels), Image=name,
                      State=dict(Running=True, Status="running", StartedAt="now",
                                 Health=dict(Status="unhealthy" if labels["hx.source"].endswith(":bad") else "healthy")),
                      NetworkSettings=dict(Ports={}), Created="now", RestartCount=0)
elif command in ("start", "stop", "restart"):
    store[name]["State"].update(Running=command!="stop", Status="exited" if command=="stop" else "running")
elif command == "rename":
    store[name] = store.pop(args[0])
elif command == "rm":
    del store[name]
elif command == "logs":
    print('2026-01-01T12:00:00Z {"level":"warn","token":"sensitive"}')
elif command == "stats":
    for key in store:
        print(key+"|0.1|32 MiB|1")
elif command == "volume":
    print("/simulated")
elif command == "unshare":
    print("100 /simulated")
else:
    sys.exit(2)
if command in ("run","start","stop","restart","rename","rm"):
    path.write_text(json.dumps(store))
