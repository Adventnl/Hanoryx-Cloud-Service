"""Register the read-only Cloudflare endpoint without printing or committing its key."""
import json
import os
from pathlib import Path
import re
import shlex
import sys
from tempfile import NamedTemporaryFile
import time
from urllib.error import HTTPError, URLError
from urllib.request import HTTPRedirectHandler, Request, build_opener


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def verify(url, key, tools):
    opener = build_opener(NoRedirect)
    opener.addheaders = [("User-Agent", "Hanoryx-Cloud/1.0")]

    def rpc(method, params, authorized=True):
        headers = {"Content-Type": "application/json", "Accept": "application/json"}
        if authorized:
            headers["Authorization"] = "Bearer " + key
        request = Request(url, json.dumps({
            "jsonrpc": "2.0", "id": 1, "method": method, "params": params,
        }).encode(), headers)
        for attempt in range(3):
            try:
                with opener.open(request, timeout=20) as response:
                    return response.status, json.load(response)
            except HTTPError as error:
                with error:
                    return error.code, {}
            except URLError:
                if attempt == 2:
                    raise
                time.sleep(1)

    status, listing = rpc("tools/list", {})
    result = listing.get("result", {})
    if status != 200 or sorted(item["name"] for item in result.get("tools", [])) != sorted(tools):
        raise RuntimeError("MCP tool discovery did not return the read-only allowlist.")
    status, search = rpc("tools/call", {"name": "wiki_search", "arguments": {"query": "Hanoryx"}})
    if status != 200 or "result" not in search or search["result"].get("isError"):
        raise RuntimeError("MCP wiki search failed.")
    if rpc("tools/list", {}, authorized=False)[0] != 401:
        raise RuntimeError("MCP anonymous request was not rejected.")
    if rpc("tools/call", {"name": "wiki_create"})[0] != 403:
        raise RuntimeError("MCP write method was not rejected.")

home = Path(os.environ.get("CODEX_HOME", Path.home() / ".codex"))
config = home / "config.toml"
headers = home / "hanoryx-wiki-headers.json"
key = sys.stdin.read().strip()
if not re.fullmatch("[0-9a-f]{64}", key):
    sys.exit("Read-only relay key unavailable")
tools = ["wiki_context", "wiki_search", "wiki_read"]
edge = Path(__file__).resolve().parents[1] / "deploy/cloudflare/wiki.json"
url = "https://" + json.loads(edge.read_text())["mcpDomain"] + "/mcp"
block = f"""
[mcp_servers.hanoryx-wiki]
url = {json.dumps(url)}
http_headers_helper = {json.dumps('/bin/cat ' + shlex.quote(str(headers)))}
enabled_tools = {json.dumps(tools)}
"""
home.mkdir(mode=0o700, exist_ok=True)
original = config.read_text() if config.exists() else ""
if "[mcp_servers.hanoryx-wiki]" in original and block.strip() not in original:
    sys.exit("A different hanoryx-wiki configuration already exists")
try:
    verify(url, key, tools)
except (RuntimeError, URLError, ValueError) as error:
    sys.exit(str(error))
with NamedTemporaryFile(mode="w",dir=home,delete=False) as f:
    json.dump({"Authorization": "Bearer " + key}, f)
os.replace(f.name, headers)
if block.strip() not in original:
    with config.open("a") as f:
        f.write(block)
print("Read-only wiki registered for new Codex sessions. Search and access checks passed.")
