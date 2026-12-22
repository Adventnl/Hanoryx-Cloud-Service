import io
import json
from pathlib import Path
import runpy
import sys
import tarfile
import tempfile
import unittest
from unittest.mock import Mock, patch
import zipfile

root = Path(__file__).resolve().parents[1] / "deploy/ubuntu/continuous"
sys.path.insert(0, str(root))
import deploy
import profile
import sync

cfg = json.loads((root / "apps.json").read_text())["hanoryx-north/athenaeum_core"]
sha = "a" * 40
edge = runpy.run_path(str(root.parents[2] / "scripts/wiki-deploy.py"))["ensure_relay_binding"].__globals__


def release(extra=None):
    tar = io.BytesIO()
    with tarfile.open(fileobj=tar, mode="w:gz") as archive:
        for name in ["REVISION", cfg["binary"], *cfg["assets"], *(extra or [])]:
            info = tarfile.TarInfo(name)
            info.size = len(sha)
            archive.addfile(info, io.BytesIO(sha.encode()))
    blob = io.BytesIO()
    with zipfile.ZipFile(blob, mode="w") as bundle:
        bundle.writestr(cfg["artifact"] + ".tar.gz", tar.getvalue())
    return blob.getvalue()


class ContinuousTests(unittest.TestCase):
    def test_release(self):
        with tempfile.TemporaryDirectory() as tmp:
            deploy.unpack(release(), cfg, sha, Path(tmp))
            self.assertTrue((Path(tmp) / cfg["binary"]).stat().st_mode & 0o100)
            with self.assertRaises(ValueError):
                deploy.unpack(release(), cfg, "b" * 40, Path(tmp))
            with self.assertRaises(ValueError):
                deploy.unpack(release(["../escape"]), cfg, sha, Path(tmp))

    def test_profile(self):
        profile.validate(cfg)
        for override in [dict(binary="../bad"), dict(domain="console.hanoryx.com"),
                         dict(environment={"VAR": "x\nRUN bad"}), dict(health={})]:
            with self.assertRaises(ValueError):
                profile.validate({**cfg, **override})

    def test_route(self):
        access = dict(required=True, teamName="test-team", audTag=["test-aud"])
        for host, policy in [("127.0.0.1", access), ("0.0.0.0", access), ("127.0.0.1", {})]:
            rule = dict(hostname=cfg["domain"], service=f"http://{host}:7466",
                        originRequest={"access": policy})
            line = "config=" + json.dumps(json.dumps(dict(ingress=[rule])))
            with patch.object(sync.subprocess, "check_output", side_effect=["12", line]):
                if host == "127.0.0.1" and policy:
                    sync.route(cfg)
                else:
                    with self.assertRaises(RuntimeError):
                        sync.route(cfg)

    def test_edge_binding_can_be_created_and_reused(self):
        config = edge["CONFIG"]
        service = dict(name=config["worker"], type="http", http_port=cfg["readOnlyMcp"],
                       host={"ipv4": "127.0.0.1", "network": {"tunnel_id": config["tunnel"]}})
        with patch.dict(edge, api=Mock(side_effect=[[], {"service_id": "new"}])):
            self.assertEqual(edge["ensure_relay_binding"](), "new")
            edge["api"].assert_called_with(edge["ACCOUNT"] + "/connectivity/directory/services",
                                           "POST", service)
        with patch.dict(edge, api=Mock(return_value=[{**service, "service_id": "existing"}])):
            self.assertEqual(edge["ensure_relay_binding"](), "existing")
            edge["api"].assert_called_once()
        service["http_port"] = cfg["bind"]
        with patch.dict(edge, api=Mock(return_value=[service])):
            with self.assertRaisesRegex(RuntimeError, "different origin"):
                edge["ensure_relay_binding"]()
            edge["api"].assert_called_once()

    def test_browser_bootstrap_protects_ingress_before_publishing_dns(self):
        ingress = [{"hostname": "another.hanoryx.com", "service": "http://127.0.0.1:9000"},
                   {"service": "http_status:404"}]
        policy = "00000000-0000-0000-0000-000000000001"
        with patch.dict(edge, api=Mock(side_effect=[[], [], {"config": {"ingress": ingress}},
                                                   {"aud": "wiki-aud"}, {}, {}])):
            edge["provision_browser"](policy)
            calls = edge["api"].call_args_list
            self.assertEqual(calls[3].args[1:], ("POST", {
                "name": cfg["name"], "domain": cfg["domain"], "type": "self_hosted",
                "policies": [{"id": policy}],
            }))
            new_ingress = calls[4].args[2]["config"]["ingress"]
            self.assertEqual(new_ingress[1:], ingress)
            self.assertEqual(new_ingress[0]["originRequest"]["access"]["audTag"], ["wiki-aud"])
            self.assertTrue(new_ingress[0]["originRequest"]["access"]["required"])
            self.assertTrue(calls[5].args[0].endswith("/dns_records"))

    def test_rollback_on_probe_failure(self):
        h = deploy.hosting
        prior = dict(Id="prior", State=dict(Running=True), Config=dict(Labels={}), NetworkSettings=dict(Ports={}))
        plan = dict(kind="web", repository="", ports=[], memory=512, mount="/data", secrets=[], expected="prior")
        candidate = dict(Id="next", Config=dict(Labels={"hx.cutover": "release"}))
        with patch.object(h, "inspect_container", side_effect=[prior, None, candidate, dict(prior, State=dict(Running=False))]), \
                patch.object(h, "uuid4", return_value="release"), patch.object(h, "pod") as pod:
            def fail():
                raise RuntimeError("failed probe")
            with self.assertRaisesRegex(RuntimeError, "failed probe"):
                h.install("app", "localhost/hx-app-" + "1"*36 + ":" + sha, 8080,
                          json.dumps(plan), local="image", bind=7466, probe=fail)
            pod.assert_any_call("rename", "app-previous", "app")
            pod.assert_called_with("start", "app")
            self.assertIn("127.0.0.1:7466:8080", next(c.args for c in pod.call_args_list if c.args[0] == "run"))


if __name__ == "__main__":
    unittest.main()
