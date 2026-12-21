import io
import json
from pathlib import Path
import sys
import tarfile
import tempfile
import unittest
from unittest.mock import patch
import zipfile

root = Path(__file__).resolve().parents[1] / "deploy/ubuntu/continuous"
sys.path.insert(0, str(root))
import deploy
import profile
import sync

cfg = json.loads((root / "apps.json").read_text())["hanoryx-north/athenaeum_core"]
sha = "a" * 40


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
        for host in ["127.0.0.1", "0.0.0.0"]:
            rule = dict(hostname=cfg["domain"], service=f"http://{host}:7466")
            line = "config=" + json.dumps(json.dumps(dict(ingress=[rule])))
            with patch.object(sync.subprocess, "check_output", side_effect=["12", line]):
                if host == "127.0.0.1":
                    sync.route(cfg)
                else:
                    with self.assertRaises(RuntimeError):
                        sync.route(cfg)

    def test_rollback_on_probe_failure(self):
        h = deploy.hosting
        with patch.object(h.subprocess, "run") as run, patch.object(h, "pod") as pod:
            run.return_value.returncode = 0
            pod.return_value = "true"
            def fail():
                raise RuntimeError("failed probe")
            with self.assertRaisesRegex(RuntimeError, "failed probe"):
                h.install("app", "localhost/hx-app-" + "1"*36 + ":" + sha, 8080,
                          local="image", bind=7466, probe=fail)
            pod.assert_any_call("rename", "app-previous", "app")
            pod.assert_called_with("start", "app")
            self.assertIn("127.0.0.1:7466:8080", next(c.args for c in pod.call_args_list if c.args[0] == "run"))


if __name__ == "__main__":
    unittest.main()
