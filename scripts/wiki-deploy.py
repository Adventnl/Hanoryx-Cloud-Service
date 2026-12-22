"""Apply Hanoryx's wiki routes using the Cloudflare control plane and hosting CLI."""
import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlparse
from urllib.request import HTTPRedirectHandler, Request, build_opener
from uuid import UUID

ROOT = Path(__file__).resolve().parents[1]
EDGE = ROOT / "deploy/cloudflare"
CONFIG = json.loads((EDGE / "wiki.json").read_text())
APP = json.loads((ROOT / "deploy/ubuntu/continuous/apps.json").read_text())[CONFIG["repository"]]
ACCOUNT = "/accounts/" + CONFIG["account"]
ZONE = "/zones/" + CONFIG["zone"]


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


OPENER = build_opener(NoRedirect)
OPENER.addheaders = [("User-Agent", "Hanoryx-Cloud/1.0")]


def api(path, method="GET", data=None):
    token = os.environ.get("CLOUDFLARE_API_TOKEN")
    if not token:
        raise RuntimeError("Set CLOUDFLARE_API_TOKEN for wiki deployment.")
    request = Request(
        "https://api.cloudflare.com/client/v4" + path,
        data=json.dumps(data).encode() if data is not None else None,
        headers={"Authorization": "Bearer " + token, "Content-Type": "application/json"},
        method=method,
    )
    try:
        with OPENER.open(request, timeout=20) as response:
            payload = json.load(response)
    except HTTPError as error:
        raise RuntimeError(f"Cloudflare {method} {path} returned HTTP {error.code}") from None
    if not payload.get("success"):
        raise RuntimeError(f"Cloudflare {method} {path} did not succeed")
    return payload["result"]


def wait_for(probe, message):
    for attempt in range(16):
        try:
            if probe():
                return
        except URLError:
            pass
        if attempt < 15:
            time.sleep(2)
    raise RuntimeError(message)


def browser_protected():
    try:
        with OPENER.open("https://" + APP["domain"] + "/", timeout=5):
            return False
    except HTTPError as error:
        with error:
            login = urlparse(error.headers.get("Location", ""))
            return (
                error.code in (302, 303, 307)
                and login.scheme == "https"
                and login.hostname == CONFIG["accessTeam"] + ".cloudflareaccess.com"
                and login.path == "/cdn-cgi/access/login/" + APP["domain"]
            )


def provision_browser(policy):
    domain = APP["domain"]
    apps_path = ZONE + "/access/apps"
    app = next((item for item in api(apps_path + "?" + urlencode({"domain": domain}))
                if item.get("domain") == domain), None)

    dns_path = ZONE + "/dns_records"
    records = api(dns_path + "?" + urlencode({"name": domain}))
    target = CONFIG["tunnel"] + ".cfargotunnel.com"
    if records and not (len(records) == 1 and records[0]["type"] == "CNAME"
                        and records[0]["content"] == target and records[0]["proxied"]):
        raise RuntimeError(f"Conflicting DNS records for {domain}")

    tunnel_path = ACCOUNT + "/cfd_tunnel/" + CONFIG["tunnel"] + "/configurations"
    config = api(tunnel_path)["config"]
    ingress = config.get("ingress") or [{"service": "http_status:404"}]
    current = [entry for entry in ingress if entry.get("hostname") == domain]
    service = f'http://127.0.0.1:{APP["bind"]}'
    if current and (len(current) != 1 or current[0].get("path") or current[0]["service"] != service):
        raise RuntimeError(f"Conflicting tunnel ingress for {domain}")

    if app is None:
        if not policy:
            raise RuntimeError("Supply --browser-policy with the approved reusable Cloudflare Access policy ID.")
        app = api(apps_path, "POST", {
            "name": APP["name"], "domain": domain, "type": "self_hosted",
            "policies": [{"id": policy}],
        })
    access = {"required": True, "teamName": CONFIG["accessTeam"], "audTag": [app["aud"]]}
    if not current:
        ingress = [{"hostname": domain, "service": service, "originRequest": {"access": access}}, *ingress]
        api(tunnel_path, "PUT", {"config": {**config, "ingress": ingress}})
    elif current[0].get("originRequest", {}).get("access") != access:
        raise RuntimeError(f"Conflicting Cloudflare Access settings on the tunnel for {domain}")

    if not records:
        api(dns_path, "POST", {"name": domain, "type": "CNAME", "content": target, "proxied": True})


def ensure_relay_binding():
    path = ACCOUNT + "/connectivity/directory/services"
    name = CONFIG["worker"]
    origin = {"ipv4": "127.0.0.1", "network": {"tunnel_id": CONFIG["tunnel"]}}
    expected = {"name": name, "type": "http", "http_port": APP["readOnlyMcp"], "host": origin}
    matches = [service for service in api(path) if service["name"] == name]
    if not matches:
        return api(path, "POST", expected)["service_id"]
    service, = matches
    host = service["host"]
    if (service["type"] != "http" or service["http_port"] != expected["http_port"]
            or service.get("https_port") or host.get("ipv6") or host.get("hostname")
            or any(host.get(key) != value for key, value in origin.items())):
        raise RuntimeError(f"Existing VPC service {name} has a different origin")
    return service["service_id"]


def anonymous_mcp_denied():
    request = Request(
        "https://" + CONFIG["mcpDomain"] + "/mcp",
        data=b'{"jsonrpc":"2.0","id":1,"method":"tools/list"}',
        headers={"Content-Type": "application/json"},
    )
    try:
        with OPENER.open(request, timeout=5):
            return False
    except HTTPError as error:
        with error:
            return error.code == 401 and error.headers.get("WWW-Authenticate") == "Bearer"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--browser-policy", type=UUID, help="approved reusable Access policy for a new browser route")
    args = parser.parse_args()
    if shutil.which("wrangler") is None:
        raise RuntimeError("Install Cloudflare Wrangler on the management machine.")
    for domain in api(ACCOUNT + "/workers/domains"):
        if domain["hostname"] == CONFIG["mcpDomain"] and domain["service"] != CONFIG["worker"]:
            raise RuntimeError("MCP hostname belongs to another Worker.")

    try:
        protected = browser_protected()
    except URLError:
        protected = False
    if not protected or args.browser_policy:
        provision_browser(str(args.browser_policy) if args.browser_policy else None)
    wait_for(browser_protected, "The public wiki did not enforce Cloudflare Access.")

    subprocess.run([ROOT / "scripts/hx", "onboard", CONFIG["repository"]], check=True)
    binding = ensure_relay_binding()
    worker = {
        "name": CONFIG["worker"], "account_id": CONFIG["account"], "main": str(EDGE / "wiki-mcp.mjs"),
        "compatibility_date": "2026-12-17", "workers_dev": False, "preview_urls": False,
        "routes": [{"pattern": CONFIG["mcpDomain"], "custom_domain": True}],
        "vpc_services": [{"binding": "WIKI_RELAY", "service_id": binding}],
    }
    with tempfile.TemporaryDirectory(prefix="hanoryx-wiki-") as tmp:
        path = Path(tmp) / "wrangler.json"
        path.write_text(json.dumps(worker))
        subprocess.run(["wrangler", "deploy", "--config", path], check=True,
                       env={**os.environ, "WRANGLER_HIDE_BANNER": "true", "CI": "true"})
    wait_for(anonymous_mcp_denied, "The public MCP relay did not return the expected bearer challenge.")
    print("Wiki deployed. Cloudflare Access and the MCP bearer challenge passed.")


if __name__ == "__main__":
    try:
        main()
    except (RuntimeError, URLError, subprocess.CalledProcessError) as error:
        raise SystemExit(str(error)) from None
