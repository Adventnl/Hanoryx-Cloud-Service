"""Disposable PostgreSQL and application services for the M1 proof."""

import http.client
import json
import os
from pathlib import Path
import re
import secrets
import subprocess
import time
from contextlib import AbstractContextManager
from urllib.error import HTTPError
from urllib.request import Request, urlopen


ROOT = Path(__file__).resolve().parent
POSTGRES = "docker.io/library/postgres@sha256:9b18b78397054fce88a9552e9d5a3ad5bb7fd258c5b3cc1c5028e46373d6ea8f"
AUTH = "docker.io/supabase/gotrue@sha256:85c8323c05854ba911a8b2968c513e7e1b4cf7ebf75a30124ae923e7127cf01f"
REST = "docker.io/postgrest/postgrest@sha256:c7cd7e265a85b05248abf53f4473fcec7e327c282d0bd0cf60f1551996d09fcf"
STORAGE = "docker.io/supabase/storage-api@sha256:4d72e2a446855a8c5e9c91b5772b39a28e9f492ef032bb30f2bb9e9749efca6f"
META = "docker.io/supabase/postgres-meta@sha256:e8c4a091fd505544cc5335abccb7e8555c65c16a78058f03269de8ee824bed2f"
APPLICATION_IMAGES = {"auth": AUTH, "rest": REST, "storage": STORAGE, "meta": META}
IMAGES = (POSTGRES, *APPLICATION_IMAGES.values())


class Stack(AbstractContextManager):
    def __init__(self, scratch, application_images):
        self.scratch = scratch
        self.application_images = APPLICATION_IMAGES | application_images
        self.prefix = f"hanoryx-proof-{secrets.token_hex(5)}"
        self.containers = []
        self.ports = {}
        self.network_created = False
        self.password = secrets.token_hex(24)

    def command(self, *args, data=None, environment=None, check=True, timeout=60):
        return subprocess.run(
            ["podman", *args], input=data, capture_output=True, text=True,
            check=check, env=os.environ | (environment or {}), timeout=timeout,
        )

    def __enter__(self):
        self.command("network", "create", self.prefix)
        self.network_created = True
        print(f"Run {self.prefix}", flush=True)
        return self

    def __exit__(self, *error):
        cleanup_failures = []
        for name in reversed(self.containers):
            result = self.command("rm", "--force", "--volumes", name, check=False)
            if result.returncode:
                exists = self.command("inspect", name, check=False)
                if exists.returncode == 0:
                    result = self.command("rm", "--force", "--volumes", name, check=False)
                    if result.returncode:
                        cleanup_failures.append(name)
        if self.network_created:
            result = self.command("network", "rm", self.prefix, check=False)
            if result.returncode:
                cleanup_failures.append(self.prefix)
        if cleanup_failures:
            print(f"Cleanup failed for {', '.join(cleanup_failures)}", flush=True)
            if error[0] is None:
                raise RuntimeError("Proof resource cleanup failed")

    def name(self, service):
        return f"{self.prefix}-{service}"

    def run(self, service, image, settings, *args, port=None, volume_path=None, memory="256m"):
        name = self.name(service)
        path = self.scratch / f"{service}.env"
        with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w") as stream:
            stream.writelines(f"{key}={value}\n" for key, value in settings.items())
        flags = ["-p", f"127.0.0.1::{port}"] if port else []
        if volume_path:
            flags += ["--volume", volume_path]
        start = time.monotonic()
        try:
            self.command(
                "run", "--detach", "--pull=never", "--name", name, "--network", self.prefix,
                "--network-alias", service, "--env-file", str(path), "--memory", memory,
                "--cpus", "1", "--pids-limit", "128", *flags, image, *args,
            )
        except subprocess.SubprocessError:
            if self.command("container", "exists", name, check=False).returncode == 0:
                self.containers.append(name)
            raise
        finally:
            path.unlink()
        self.containers.append(name)
        if port:
            address = self.command("port", name, f"{port}/tcp").stdout.strip()
            host, external_port = address.rsplit(":", 1)
            if host != "127.0.0.1":
                raise RuntimeError(f"{service} did not bind to loopback")
            self.ports[service] = int(external_port)
        return start

    def ready(self, description, start, probe):
        deadline = time.monotonic() + 60
        while time.monotonic() < deadline:
            try:
                if probe():
                    print(f"Ready {description} in {time.monotonic() - start:.2f}s", flush=True)
                    return
            except (OSError, http.client.HTTPException):
                pass
            name = self.name(description)
            if name in self.containers:
                state = self.command("inspect", "--format", "{{.State.Status}}", name).stdout.strip()
                if state in {"exited", "dead", "stopped"}:
                    logs = self.command("logs", "--tail", "5", name)
                    excerpt = re.sub(r"(?i)(?:postgres(?:ql)?://\S+|[a-f0-9]{24,})", "[redacted]", logs.stderr + logs.stdout)
                    raise RuntimeError(f"{description} exited before readiness\n{excerpt}")
            time.sleep(0.25)
        raise RuntimeError(f"{description} did not become ready")

    def start_postgres(self, service="db"):
        start = self.run(
            service, POSTGRES, {"POSTGRES_PASSWORD": self.password, "POSTGRES_INITDB_ARGS": "--auth-host=scram-sha-256"},
            "-c", "max_connections=48", "-c", "shared_buffers=64MB", memory="512m",
        )
        self.ready(service, start, lambda: self.psql("SELECT 1", service=service, check=False).returncode == 0)
        self.psql((ROOT / "cluster.sql").read_text(), service=service)

    def psql(self, sql, *, database="postgres", user="postgres", password=None,
             variables=None, environment=None, check=True, service="db"):
        env = {"PGPASSWORD": password or self.password} | (environment or {})
        env_args = [item for key in env for item in ("--env", key)]
        params = [item for key, value in (variables or {}).items() for item in ("-v", f"{key}={value}")]
        return self.command(
            "exec", "-i", *env_args, self.name(service), "psql", "-X", "-w", "-Atq",
            "--host=127.0.0.1", f"--dbname={database}", f"--username={user}", "-v", "ON_ERROR_STOP=1",
            *params, data=sql, environment=env, check=check,
        )

    def dump(self, command, *flags):
        return self.command(
            "exec", "--env", "PGPASSWORD", self.name("db"), command,
            "--host=127.0.0.1", "--username=postgres", "--no-password", *flags,
            environment={"PGPASSWORD": self.password},
        ).stdout

    def request(self, service, path, *, method="GET", body=None, token=None, headers=None):
        headers = dict(headers or {})
        if token:
            headers["Authorization"] = f"Bearer {token}"
        if isinstance(body, bytes):
            headers["Content-Type"] = "application/octet-stream"
        elif body is not None:
            headers["Content-Type"] = "application/json"
            body = json.dumps(body).encode()
        request = Request(f"http://127.0.0.1:{self.ports[service]}{path}", data=body, headers=headers, method=method)
        try:
            with urlopen(request, timeout=5) as response:
                return response.status, response.read()
        except HTTPError as error:
            with error:
                return error.code, error.read()


class Project:
    def __init__(self, stack, name, allow_signup):
        self.stack = stack
        self.name = name
        self.issuer = f"https://{name}.invalid/auth/v1"
        self.audience = name
        self.passwords = {role: secrets.token_hex(24) for role in ("sql", "auth", "rest", "storage")}
        self.key = secrets.token_hex(32)
        self.allow_signup = allow_signup

    def role(self, kind):
        return f"{self.name}_{kind}"

    def uri(self, kind):
        return f"postgresql://{self.role(kind)}:{self.passwords[kind]}@db:5432/{self.name}"

    def provision(self):
        self.stack.psql(
            (ROOT / "project.sql").read_text(), variables={"project": self.name, "issuer": self.issuer},
            environment={
                f"PROOF_{kind.upper()}_PASSWORD": value
                for kind, value in self.passwords.items() if kind != "sql"
            } | {"PROOF_ADMIN_PASSWORD": self.passwords["sql"]},
        )

    def start_auth(self):
        service = self.role("auth")
        start = self.stack.run(service, self.stack.application_images["auth"], {
            "API_EXTERNAL_URL": self.issuer,
            "GOTRUE_API_HOST": "0.0.0.0",
            "GOTRUE_API_PORT": "9999",
            "GOTRUE_DB_DRIVER": "postgres",
            "GOTRUE_DB_NAMESPACE": "auth",
            "GOTRUE_DB_DATABASE_URL": self.uri("auth"),
            "GOTRUE_DB_MAX_POOL_SIZE": "3",
            "GOTRUE_DB_MAX_IDLE_POOL_SIZE": "2",
            "GOTRUE_SITE_URL": f"https://{self.name}.invalid",
            "GOTRUE_DISABLE_SIGNUP": str(not self.allow_signup).lower(),
            "GOTRUE_EXTERNAL_EMAIL_ENABLED": "true",
            "GOTRUE_MAILER_AUTOCONFIRM": "true",
            "GOTRUE_JWT_ISSUER": self.issuer,
            "GOTRUE_JWT_AUD": self.audience,
            "GOTRUE_JWT_DEFAULT_GROUP_NAME": self.role("user"),
            "GOTRUE_JWT_ADMIN_ROLES": self.role("auth_admin"),
            "GOTRUE_JWT_EXP": "300",
            "GOTRUE_JWT_SECRET": self.key,
        }, port=9999)
        self.stack.ready(service, start, lambda: self.stack.request(service, "/health")[0] == 200)

    def start_rest(self):
        service = self.role("rest")
        start = self.stack.run(service, self.stack.application_images["rest"], {
            "PGRST_DB_URI": self.uri("rest"),
            "PGRST_DB_SCHEMAS": "app",
            "PGRST_DB_ANON_ROLE": self.role("anonymous"),
            "PGRST_DB_PRE_REQUEST": "guard.check_token",
            "PGRST_DB_POOL": "3",
            "PGRST_JWT_SECRET": self.key,
            "PGRST_JWT_AUD": self.audience,
            "PGRST_SERVER_PORT": "3000",
        }, port=3000)
        self.stack.ready(service, start, lambda: self.stack.request(service, "/notes")[0] == 200)

    def start_storage(self, service_token, anon_token):
        service = self.role("storage")
        start = self.stack.run(service, self.stack.application_images["storage"], {
            "DATABASE_URL": self.uri("storage"),
            "DATABASE_MAX_CONNECTIONS": "3",
            "AUTH_JWT_SECRET": self.key,
            "ANON_KEY": anon_token,
            "SERVICE_KEY": service_token,
            "DB_ANON_ROLE": self.role("anonymous"),
            "DB_AUTHENTICATED_ROLE": self.role("user"),
            "DB_SERVICE_ROLE": self.role("objects"),
            "DB_SUPER_USER": service,
            "DB_REJECT_SUPER_USER_ROLE": "true",
            "DB_INSTALL_ROLES": "false",
            "DB_ALLOW_MIGRATION_REFRESH": "false",
            "STORAGE_BACKEND": "file",
            "GLOBAL_S3_BUCKET": "proof",
            "FILE_STORAGE_BACKEND_PATH": "/var/lib/storage",
            "STORAGE_PUBLIC_URL": f"https://{self.name}.invalid",
            "TENANT_ID": self.name,
            "REGION": "local",
            "FILE_SIZE_LIMIT": "1048576",
            "ENABLE_IMAGE_TRANSFORMATION": "false",
        }, port=5000, volume_path="/var/lib/storage", memory="384m")
        self.stack.ready(service, start, lambda: self.stack.request(service, "/status")[0] == 200)
        self.stack.psql(
            """
            BEGIN;
            CREATE POLICY service_buckets ON storage.buckets FOR ALL TO :"service" USING (true) WITH CHECK (true);
            CREATE POLICY service_objects ON storage.objects FOR ALL TO :"service" USING (true) WITH CHECK (true);
            COMMIT;
            """, database=self.name, variables={"service": self.role("objects")},
        )

    def sql(self, query, *, database=None, kind="sql", check=True):
        return self.stack.psql(
            query, database=database or self.name, user=self.role(kind),
            password=self.passwords[kind], check=check,
        )
