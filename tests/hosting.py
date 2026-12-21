"""Run with python3 tests/hosting.py. No containers or network required."""
import importlib.util
import json
from pathlib import Path
import unittest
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
    def test_stalwart(self):
        detected = repository.analyze("stalwartlabs/stalwart", [], {"Dockerfile": "EXPOSE 443 25 8080", "Cargo.toml": "postgres"})
        self.assertEqual(detected["suggestions"], [])
        config, ports = hosting.plan(detected["image"], 0, None)
        self.assertEqual(ports, [8080])
        self.assertEqual([target for _, target in hosting.volumes("app", config)], ["/var/lib/stalwart", "/etc/stalwart"])

    def test_paths(self):
        config, ports = hosting.plan(image, 0, None)
        self.assertEqual(ports, [])
        for overrides in (dict(mount='/data:Z'), dict(mount='/../root'), dict(ports=[-1]),
                          dict(kind="worker", ports=[80]), dict(ports=[22, 22]), dict(secrets=["SITE_PASSWORD"])):
            with self.assertRaises(ValueError):
                hosting.plan(image, 0, json.dumps({**config, **overrides}))
        with self.assertRaises(ValueError):
            hosting.plan('example.invalid/app:1', 80, None)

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
        self.assertEqual(repository.analyze("protonmail/proton-bridge", [], {})["kind"], "bridge")

    def test_static_import(self):
        tree = [{"path": p, "mode": "100644", "size": 12} for p in ["index.html","assets/a.js",".env","../outside.js","package.json"]]
        with patch.object(repository, "fetch", side_effect=lambda url, limit:
                          json.dumps({"sha":"a"*40}) if "/commits/" in url else
                          json.dumps({"tree":tree}) if "/trees/" in url else "sample"):
            site = repository.inspect("owner/react", True)
        self.assertEqual(site["files"], {"index.html":"sample","assets/a.js":"sample"})


if __name__ == "__main__":
    unittest.main()
