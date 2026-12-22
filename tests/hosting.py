"""Run with python3 tests/hosting.py. No containers or network required."""
import importlib.util
import json
from pathlib import Path
import unittest
import tempfile
from unittest.mock import patch


def helper(name):
    source = Path(__file__).parents[1] / 'deploy' / 'ubuntu' / (name + '.py')
    spec = importlib.util.spec_from_file_location(name, source)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


hosting = helper("hosting")
repository = helper("repository")
image = 'ghcr.io/example/app:stable'


class HostingTests(unittest.TestCase):
    def test_generic_image_and_legacy_adoption(self):
        repo = "stalwartlabs/stalwart"
        detected = repository.analyze(repo, [], {"Dockerfile": "EXPOSE 443 25 8080", "Cargo.toml": "postgres"})
        self.assertEqual((detected["kind"], detected["port"], detected["suggestions"]), ("web",443,["database"]))
        config, ports = hosting.plan("docker.io/" + repo + ":v1", 0, None)
        self.assertEqual(ports, [])
        self.assertEqual(hosting.volumes("app", config), [("app-data", "/data")])
        adopted = hosting.adopt(dict(config, kind="stalwart", mount="/var/lib/stalwart"))
        self.assertEqual(adopted["kind"], "web")
        self.assertTrue(adopted["chown"])
        self.assertEqual(hosting.volumes("app", adopted), [("app-data","/var/lib/stalwart"),("app-config","/etc/stalwart")])

    def test_interrupted_cutover(self):
        with tempfile.TemporaryDirectory() as directory:
            name = str(Path(directory) / "app")
            state = dict(token="candidate", previous="old", running=True, accepted=False)
            hosting.checkpoint(name, state)
            live = dict(Id="new", Config=dict(Labels={"hx.cutover":"other"}))
            prior = dict(Id="old", State=dict(Running=False))
            with patch.object(hosting, "inspect_container", side_effect=[live, prior]), patch.object(hosting,"pod") as pod:
                with self.assertRaises(RuntimeError):
                    hosting.recover(name)
                pod.assert_not_called()
            live["Config"]["Labels"]["hx.cutover"]="candidate"
            with patch.object(hosting, "inspect_container", side_effect=[live, prior]), patch.object(hosting,"pod") as pod:
                hosting.recover(name)
                pod.assert_any_call("rm","-f","-v",name)
                pod.assert_any_call("rename",name+"-previous",name)
                pod.assert_called_with("start",name)
                hosting.recover(name)
                self.assertEqual(pod.call_count,3)
            hosting.checkpoint(name, dict(state,accepted=True))
            with patch.object(hosting, "inspect_container", side_effect=[live, prior]), patch.object(hosting,"pod") as pod:
                hosting.recover(name)
                pod.assert_called_once_with("rm","-v",name+"-previous")

    def test_redaction(self):
        stamp = "2026-01-01T12:00:00.111Z"
        rows = hosting.log_events(stamp+' {"level":"password","message":"secret"}\n'+stamp+" WARN token=private")
        self.assertEqual(rows,[dict(at=stamp,level="unknown"),dict(at=stamp,level="warn")])

    def test_paths(self):
        config, ports = hosting.plan(image, 0, None)
        self.assertEqual(ports, [])
        for overrides in (dict(mount='/data:Z'), dict(mount='/../root'), dict(ports=[-1]), dict(udp=[0]), dict(configMount="/data"),
                          dict(kind="worker", ports=[80]), dict(ports=[22, 22]), dict(secrets=["SITE_PASSWORD"])):
            with self.assertRaises(ValueError):
                hosting.plan(image, 0, json.dumps({**config, **overrides}))
        with self.assertRaises(ValueError):
            hosting.plan('example.invalid/app:1', 80, None)

    def test_host_import_is_bound_to_target_and_skips_registry(self):
        project = "22222222-2222-4222-8222-222222222222"
        other = "11111111-1111-4111-8111-111111111111"
        tag = f"localhost/hx-import-{project}:" + "a" * 40
        with tempfile.TemporaryFile() as lock, patch.object(hosting, "open", return_value=lock, create=True), \
             patch.object(hosting, "recover"), patch.object(hosting, "inspect_container", return_value=None), \
             patch.object(hosting, "pod", return_value="a" * 64) as pod, \
             patch.object(hosting, "pull") as pull, patch("builtins.print"):
            hosting.main(project, "resolve", tag, "0", "")
            pod.assert_called_once_with("image", "inspect", "--format", "{{.Id}}", tag)
            pull.assert_not_called()
            with self.assertRaises(ValueError):
                hosting.main(other, "resolve", tag, "0", "")

    def test_github(self):
        with patch.object(repository, "fetch") as fetch:
            for repo in ["../example", "example/name?query", "owner/../../file", "https://example.com"]:
                with self.assertRaises(ValueError):
                    repository.inspect(repo, False)
            fetch.assert_not_called()
        result = repository.analyze("owner/app", ["Dockerfile"], {"Dockerfile": "EXPOSE 3000/tcp", "package.json": '{"dependencies":{"pg":"1","passport":"1"}}'})
        self.assertEqual(result["port"], 3000)
        self.assertEqual(result["suggestions"], ["database", "auth"])
        self.assertEqual(repository.analyze("owner/app", ["index.html"], {})["kind"], "site")
        self.assertEqual(repository.analyze("owner/app", ["Procfile"], {"Procfile":"worker: ./run"})["kind"], "worker")
        self.assertEqual(repository.analyze("protonmail/proton-bridge", [], {})["kind"], "web")

    def test_static_import(self):
        tree = [{"path": p, "mode": "100644", "size": 12} for p in ["index.html","assets/a.js",".env","../outside.js","package.json"]]
        with patch.object(repository, "fetch", side_effect=lambda url, limit:
                          json.dumps({"sha":"a"*40}) if "/commits/" in url else
                          json.dumps({"tree":tree}) if "/trees/" in url else "sample"):
            site = repository.inspect("owner/react", True)
        self.assertEqual(site["files"], {"index.html":"sample","assets/a.js":"sample"})


if __name__ == "__main__":
    unittest.main()
