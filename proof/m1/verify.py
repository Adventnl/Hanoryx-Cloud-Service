"""Exercise two isolated backends with synthetic records on Ubuntu."""

import argparse
import base64
from concurrent.futures import ThreadPoolExecutor
import hashlib
import hmac
import json
import os
import secrets
import subprocess
import tempfile
import time
from pathlib import Path

from stack import APPLICATION_IMAGES, POSTGRES, Project, Stack


def require(condition, description):
    if not condition:
        raise RuntimeError(description)


def claim_segment(value):
    return base64.urlsafe_b64encode(json.dumps(value, separators=(",", ":")).encode()).rstrip(b"=")


def mint(project, *, key=None, role=None, **claims):
    payload = {
        "role": project.role("user"),
        "iss": project.issuer,
        "aud": project.audience,
        "exp": int(time.time()) + 300,
    } | claims
    if role:
        payload["role"] = project.role(role)
    message = claim_segment({"alg": "HS256", "typ": "JWT"}) + b"." + claim_segment(payload)
    signed = hmac.digest((key or project.key).encode(), message, hashlib.sha256)
    return (message + b"." + base64.urlsafe_b64encode(signed).rstrip(b"=")).decode()


def call(project, kind, path, expected, *, message=None, **kwargs):
    status, body = project.stack.request(project.role(kind), path, **kwargs)
    if status not in expected or message is not None:
        try:
            detail = json.loads(body).get("message", "")[:180]
        except (ValueError, AttributeError, TypeError):
            detail = ""
        if status not in expected or (message and message not in detail):
            raise RuntimeError(f"{project.name} {kind} {path.split('?')[0]}: HTTP {status}, expected {expected}. {detail}")
    return body


def auth_users(a, b):
    credentials = {"email": "owner@example.test", "password": secrets.token_urlsafe(24)}
    call(b, "auth", "/signup", (422, 403, 400), method="POST", body=credentials)
    service_b = mint(b, role="auth_admin")
    call(b, "auth", "/admin/users", (200, 201), method="POST",
         body=credentials | {"email_confirm": True}, token=service_b)

    result = json.loads(call(a, "auth", "/signup", (200,), method="POST", body=credentials))
    token_a = result["access_token"]
    result = json.loads(call(b, "auth", "/token?grant_type=password", (200,), method="POST", body=credentials))
    token_b = result["access_token"]
    for project, token, other in ((a, token_a, token_b), (b, token_b, token_a)):
        user = json.loads(call(project, "auth", "/user", (200,), token=token))
        require(user["role"] == project.role("user"), f"{project.name} Auth role mismatch")
        call(project, "auth", "/user", (401, 403), token=other)
    user_a = json.loads(call(a, "auth", "/user", (200,), token=token_a))
    user_b = json.loads(call(b, "auth", "/user", (200,), token=token_b))
    require(user_a["id"] != user_b["id"], "same email unexpectedly shares app identity")
    print("PASS independent signup, separate users for one email, cross-project Auth rejection", flush=True)
    return (token_a, user_a["id"]), (token_b, user_b["id"])


def sql_and_rest(a, b, users):
    for project, other, (token, user_id), (other_token, other_id) in (
        (a, b, users[0], users[1]), (b, a, users[1], users[0]),
    ):
        ret = project.sql("SELECT current_database(), current_user").stdout.strip()
        require(ret == f"{project.name}|{project.role('sql')}", "scoped SQL has the wrong database or role")
        for kind in project.passwords:
            for database in (other.name, "postgres", "template1"):
                result = project.sql("SELECT 1", database=database, kind=kind, check=False)
                require(result.returncode != 0 and "permission denied for database" in result.stderr,
                        f"{project.role(kind)} unexpectedly reached {database}")
        result = project.sql(f"SET ROLE {other.role('user')}", kind="rest", check=False)
        require(result.returncode != 0 and "permission denied to set role" in result.stderr,
                f"{project.role('rest')} can assume another project's runtime role")
        require(project.sql("CREATE ROLE unexpected_fixture", check=False).returncode != 0,
                "project SQL role was granted CREATEROLE")
        require(project.sql("CREATE DATABASE unexpected_fixture", check=False).returncode != 0,
                "project SQL role was granted CREATEDB")
        require(project.sql("SELECT * FROM auth.users", check=False).returncode != 0,
                "project SQL role can read application auth credentials")

        call(project, "rest", "/notes", (201,), method="POST", token=token,
             body={"owner_id": user_id, "body": project.name})
        rows = json.loads(call(project, "rest", "/notes", (200,), token=token))
        require(rows == [{"owner_id": user_id, "body": project.name}], "REST returned unexpected rows")
        require(json.loads(call(project, "rest", "/notes", (200,))) == [], "anonymous REST bypassed RLS")
        call(project, "rest", "/notes", (403,), method="POST", token=token,
             body={"owner_id": other_id, "body": "different user"})
        require(project.sql("TABLE app.notes").stdout.strip() == f"{user_id}|{project.name}",
                "scoped SQL did not read the project REST write")
        rpc = json.loads(call(project, "rest", "/rpc/who_am_i", (200,), token=token))
        require(rpc == user_id, "project RPC returned the wrong identity")
        for invalid in (
            other_token,
            mint(project, iss=other.issuer, sub=user_id),
            mint(project, aud=other.audience, sub=user_id),
            mint(project, exp=int(time.time()) - 60, sub=user_id),
            mint(project, key=secrets.token_hex(32), sub=user_id),
        ):
            call(project, "rest", "/notes", (401, 403), token=invalid)
        for _ in range(8):
            call(project, "rest", "/notes", (200,), token=token)
    counts = a.stack.psql(
        "SELECT usename || '=' || count(*) FROM pg_stat_activity "
        "WHERE usename ~ '^project_[ab]_(auth|rest|storage)$' GROUP BY usename ORDER BY usename"
    ).stdout.strip().splitlines()
    require(all(int(entry.split("=")[-1]) <= 4 for entry in counts), "connection budget exceeded")
    print(f"PASS scoped SQL, protected roles, REST, RLS, RPC, JWT validation and bounded pools ({', '.join(counts)})", flush=True)


def storage(project, other, token, other_token):
    service = mint(project, role="objects")
    bucket = "/bucket"
    call(project, "storage", bucket, (200,), method="POST", body={"id": "proof", "name": "proof"}, token=service)
    call(project, "storage", bucket, (400, 401, 403), token=other_token, message="signature verification failed")
    obj = "/object/proof/fixture.txt"
    read = "/object/authenticated/proof/fixture.txt"
    payload = project.name.encode()
    call(project, "storage", obj, (200,), method="POST", body=payload, token=service)
    call(project, "storage", obj, (400, 403), method="POST", body=b"unexpected", token=token)
    call(project, "storage", "/object/public/proof/fixture.txt", (400, 403, 404))
    call(project, "storage", read, (400, 403, 404), token=token)
    require(call(project, "storage", read, (200,), token=service) == payload, "Storage payload mismatch")
    for method, path, body in (("GET", read, None), ("POST", obj, payload), ("DELETE", obj, None)):
        call(project, "storage", path, (400, 401, 403), method=method, body=body,
             token=other_token, message="signature verification failed")

    signed = json.loads(call(project, "storage", "/object/sign/proof/fixture.txt", (200,),
                            method="POST", body={"expiresIn": 2}, token=service))
    signed_path = signed["signedURL"]
    require(signed_path.startswith("/object/sign/"), "Unexpected signed URL")
    require(call(project, "storage", signed_path, (200,)) == payload, "Signed Storage download did not match")
    call(other, "storage", signed_path, (400, 401, 403, 404))
    time.sleep(3)
    call(project, "storage", signed_path, (400, 401, 403, 404))

    start = time.monotonic()
    project.stack.command("restart", project.stack.name(project.role("storage")))
    project.stack.ready(project.role("storage"), start, lambda: project.stack.request(project.role("storage"), "/status")[0] == 200)
    require(call(project, "storage", read, (200,), token=service) == payload, "Storage object was lost on restart")
    call(project, "storage", obj, (200,), method="DELETE", token=service)
    call(project, "storage", read, (400, 404), token=service)


def restore(stack, projects):
    start = time.monotonic()
    roles = stack.dump("pg_dumpall", "--roles-only", "--no-role-passwords")
    # The restore cluster creates its own bootstrap role and password.
    roles = "\n".join(line for line in roles.splitlines()
                      if not line.startswith(("CREATE ROLE postgres;", "ALTER ROLE postgres ")))
    stack.start_postgres("restore")
    stack.psql(roles, service="restore")
    for project in projects:
        backup = stack.dump("pg_dump", "--create", f"--dbname={project.name}")
        stack.psql(backup, service="restore")
    for project in projects:
        values = stack.psql(
            "SELECT body FROM app.notes; SELECT count(*) FROM auth.users;"
            "SELECT has_database_privilege('project_a_sql', 'project_b', 'CONNECT');",
            database=project.name, service="restore",
        ).stdout.splitlines()
        require(values == [project.name, "1", "f"], f"{project.name} restore did not recover data and grants")
    print(f"PASS PostgreSQL roles, grants, project data and Auth metadata restored in {time.monotonic() - start:.2f}s", flush=True)


def studio_contract(stack, projects):
    key = secrets.token_hex(32)
    start = stack.run("meta", stack.application_images["meta"], {
        "CRYPTO_KEY": key,
        "PG_META_PORT": "8080",
        "PG_META_DB_URL": "postgresql://unbound@db:5432/postgres",
    }, port=8080)
    stack.ready("meta", start, lambda: stack.request("meta", "/health")[0] == 200)
    bindings = {}
    for project in projects:
        # CryptoJS's passphrase format is part of this pinned component's wire protocol.
        encrypted = subprocess.run(
            ["openssl", "enc", "-aes-256-cbc", "-md", "md5", "-a", "-A", "-pass", "env:PROOF_META_KEY"],
            input=project.uri("sql"), env=os.environ | {"PROOF_META_KEY": key},
            text=True, capture_output=True, check=True,
        ).stdout
        bindings[project.name] = {"x-connection-encrypted": encrypted}

    def query(project, sql, params=None):
        status, data = stack.request(
            "meta", "/query", method="POST", headers=bindings[project.name],
            body={"query": sql, "parameters": params or []},
        )
        require(status == 200, f"postgres-meta query on {project.name} returned HTTP {status}")
        return json.loads(data)

    for project in projects:
        status, data = stack.request("meta", "/tables?included_schemas=app", headers=bindings[project.name])
        require(status == 200 and [table["name"] for table in json.loads(data)] == ["notes"],
                "postgres-meta did not list the bound project's table")
        require(query(project, "UPDATE app.notes SET body = $1 WHERE body = $2 RETURNING body",
                      [f"{project.name} edit", project.name]) == [{"body": f"{project.name} edit"}],
                "postgres-meta did not edit the bound project's row")

    def verify(project):
        rows = query(project, "SELECT current_database() AS database, current_user AS role, body FROM app.notes")
        require(rows == [{"database": project.name, "role": project.role("sql"), "body": f"{project.name} edit"}],
                "postgres-meta returned another project's SQL context")

    with ThreadPoolExecutor(max_workers=2) as workers:
        list(workers.map(verify, projects * 4))
    status, _ = stack.request("meta", "/query", method="POST", body={"query": "SELECT 1"})
    require(status >= 400, "postgres-meta fallback connected without a project binding")
    print("PASS one postgres-meta instance with project-bound table edits, SQL and concurrent switches", flush=True)


def run(application_images):
    with tempfile.TemporaryDirectory(prefix="hanoryx-proof-") as scratch, Stack(Path(scratch), application_images) as stack:
        projects = [Project(stack, "project_a", True), Project(stack, "project_b", False)]
        a, b = projects
        try:
            stack.start_postgres()
            for project in projects:
                project.provision()
                project.start_auth()
                project.start_rest()
            users = auth_users(a, b)
            sql_and_rest(a, b, users)
            for project in projects:
                project.start_storage(mint(project, role="objects"), mint(project, role="anonymous"))
            storage(a, b, users[0][0], users[1][0])
            storage(b, a, users[1][0], users[0][0])
            print("PASS isolated Storage metadata, objects, authorization, signed URLs and restart", flush=True)
            restore(stack, projects)
            studio_contract(stack, projects)
            print(stack.command("stats", "--no-stream", *stack.containers).stdout, end="")
            for image in (POSTGRES, *stack.application_images.values()):
                summary = stack.command(
                    "image", "inspect", "--format", "{{if .Digest}}{{.Digest}}{{else}}{{.Id}}{{end}} {{.Size}}", image,
                )
                print(image, summary.stdout.strip())
        except subprocess.CalledProcessError as error:
            # Arguments may contain configuration. Print only the exit status.
            raise RuntimeError(f"Container or SQL command exited with status {error.returncode}") from None


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for component in APPLICATION_IMAGES:
        parser.add_argument(f"--{component}-image", metavar="IMAGE", help=f"use a local {component} image")
    options = parser.parse_args()
    application_images = {
        component: getattr(options, f"{component}_image")
        for component in APPLICATION_IMAGES
        if getattr(options, f"{component}_image") is not None
    }
    try:
        run(application_images)
    except (OSError, RuntimeError) as error:
        parser.exit(1, f"{error}\n")
