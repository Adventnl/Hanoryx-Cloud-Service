#!/usr/bin/python3 -I
"""Read public GitHub metadata and small text sites. Never run repository code."""
import concurrent.futures
import json
import re
import sys
import urllib.request


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def fetch(url, limit):
    with urllib.request.build_opener(NoRedirect).open(url, timeout=8) as response:
        data = response.read(limit + 1)
        if len(data) > limit:
            raise ValueError("File too large")
        return data.decode()


def analyze(repo, paths, files):
    evidence = list(files)
    text = "\n".join(files.values()).lower()
    suggestions = []
    if re.search(r'postgres|psycopg|database_url|prisma|\bpg\b|sqlalchemy', text) or 'prisma/schema.prisma' in paths:
        suggestions.append("database")
    if re.search(r'next-auth|passport|authlib|@supabase/auth|openid', text):
        suggestions.append("auth")
    if 'postgrest' in text:
        suggestions.append("rest")
    if '@supabase/storage' in text or 's3client' in text:
        suggestions.append("storage")
    port = re.search(r'(?im)^\s*EXPOSE\s+(\d{1,5})\b', files.get('Dockerfile', ''))
    port = int(port[1]) if port and int(port[1]) <= 65535 else None
    kind, image = "web", ""
    if repo == "stalwartlabs/stalwart":
        kind, image, port, suggestions = "stalwart", "docker.io/stalwartlabs/stalwart:v1", 8080, []
    elif repo == "protonmail/proton-bridge":
        kind, port, suggestions = "bridge", None, []
    elif "index.html" in paths and "Dockerfile" not in paths and "package.json" not in paths:
        kind = "site"
        evidence.append("index.html")
    elif not port and re.search(r'(?m)^worker:|\b(celery|bullmq|sidekiq)\b', text):
        kind = "worker"
    elif not port and "Dockerfile" in paths:
        kind = "service"
    elif not port and re.search(r'"(next|express|nuxt|fastify)"', text):
        port = 3000
    elif not port and "fastapi" in text:
        port = 8000
    return dict(repository=repo, evidence=evidence, kind=kind, image=image, port=port,
                suggestions=suggestions)


def inspect(repository, site):
    repo = repository.lower()
    if not re.fullmatch(r'[a-z0-9][a-z0-9-]{0,38}/[a-z0-9_][a-z0-9._-]{0,99}', repo):
        raise ValueError("Invalid repository")
    base = 'https://api.github.com/repos/' + repo
    sha = json.loads(fetch(base + '/commits/HEAD', 4_000_000))['sha']
    if not re.fullmatch('[0-9a-f]{40}', sha):
        raise ValueError("Invalid commit")
    tree = json.loads(fetch(base + '/git/trees/' + sha + '?recursive=1', 6_000_000))
    paths = {row['path']: row['size'] for row in tree['tree'] if row['mode'] in ('100644', '100755')}
    manifests = ['Dockerfile', 'package.json', 'Cargo.toml', 'go.mod', 'requirements.txt',
                 'pyproject.toml', 'Procfile', 'compose.yaml', 'docker-compose.yml', 'wrangler.toml',
                 'composer.json', 'Gemfile', 'pom.xml', '.env.example', 'prisma/schema.prisma']
    selected = [p for p in manifests if paths.get(p, 100001) <= 100000]
    assets = []
    if site:
        assets = [p for p in paths if len(p) <= 160 and re.fullmatch(
            r'(?:[a-zA-Z0-9_-][a-zA-Z0-9_.-]*/)*[a-zA-Z0-9_-][a-zA-Z0-9_.-]*\.(html|css|js|mjs|svg|txt|json)', p)
                  and p not in manifests and p != 'package-lock.json']
        if tree.get("truncated") or "index.html" not in assets or len(assets) > 100 or sum(paths[p] for p in assets) > 1500000:
            raise ValueError("Upload the built site manually")

    def read(path):
        return fetch(f'https://raw.githubusercontent.com/{repo}/{sha}/{path}', paths[path])

    with concurrent.futures.ThreadPoolExecutor(max_workers=5) as pool:
        files = dict(zip(selected, pool.map(read, selected)))
        result = analyze(repo, paths, files)
        result['commit'] = sha
        if site:
            result['files'] = dict(zip(assets, pool.map(read, assets)))
        return result


if __name__ == '__main__':
    print(json.dumps(inspect(sys.argv[1], sys.argv[2] == 'site')))
