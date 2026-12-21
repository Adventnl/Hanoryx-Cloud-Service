"""Register the read-only Cloudflare endpoint without printing or committing its key."""
import json
import os
from pathlib import Path
import re
import sys
from tempfile import NamedTemporaryFile

home = Path(os.environ.get("CODEX_HOME", Path.home() / ".codex"))
config = home / "config.toml"
headers = home / "hanoryx-wiki-headers.json"
key = sys.stdin.read().strip()
if not re.fullmatch("[0-9a-f]{64}", key):
    sys.exit("Read-only relay key unavailable")
block = f"""
[mcp_servers.hanoryx-wiki]
url = "https://mcp.hanoryx.com/mcp"
http_headers_helper = {json.dumps('/bin/cat ' + str(headers))}
enabled_tools = ["wiki_context", "wiki_search", "wiki_read"]
"""
home.mkdir(mode=0o700, exist_ok=True)
original = config.read_text() if config.exists() else ""
if "[mcp_servers.hanoryx-wiki]" in original and block.strip() not in original:
    sys.exit("A different hanoryx-wiki configuration already exists")
with NamedTemporaryFile(mode="w",dir=home,delete=False) as f:
    json.dump({"Authorization": "Bearer " + key}, f)
os.replace(f.name, headers)
if block.strip() not in original:
    with config.open("a") as f:
        f.write(block)
print("Read-only wiki registered for new Codex sessions.")
