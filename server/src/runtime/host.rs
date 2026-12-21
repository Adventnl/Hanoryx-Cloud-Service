use super::*;
use std::{
    io::Write,
    process::{Command, Stdio},
    thread::sleep,
};

const POSTGRES: &str = "8164afa59e26be9f78959e538d6c9da8553d67e601d8ebd0d5e9cbf558c3986e";
const AUTH: &str = "e71d986b432eb396980d0f27e50a289e7bf3ff1a447e372f97b3e47d1ca2b3d8";
const REST: &str = "778e63f120f0251780c63c6e7735700b748868172e3769850f29b617f76ea11a";
const STORAGE: &str = "92f9e268888c2536e0c0c9c688582e13938bfb0795196ec7e9428401aee1df22";
const META: &str = "3ceccd238dc05e30a7412e26c553f7d92fea22adda430d4cf3a910e7f3e1e1ad";

pub fn run(mut command: Command, input: &str) -> Result<String> {
    let mut child = command
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|_| "Host command unavailable")?;
    let sent = child.stdin.take().unwrap().write_all(input.as_bytes());
    let output = child
        .wait_with_output()
        .map_err(|_| "Host command interrupted")?;
    if !output.status.success() || sent.is_err() {
        return Err("Host operation failed");
    }
    Ok(String::from_utf8_lossy(&output.stdout).trim().to_owned())
}
fn pod(args: &[&str]) -> Command {
    let mut c = Command::new("timeout");
    c.args(["-k", "3", "40", "podman"]).args(args);
    c
}
fn check(name: &str) -> Result<()> {
    if run(
        pod(&[
            "inspect",
            "--format",
            "{{index .Config.Labels \"hanoryx.managed\"}}",
            name,
        ]),
        "",
    )? != "v1"
    {
        return Err("Unmanaged container");
    }
    Ok(())
}
pub fn lifecycle(name: &str, action: &str) -> Result<()> {
    check(name)?;
    run(pod(&[action, name]), "")?;
    Ok(())
}
fn ensure(
    name: &str,
    image: &str,
    env: &[(&str, &str)],
    flags: &[&str],
    args: &[&str],
) -> Result<()> {
    if run(pod(&["container", "exists", name]), "").is_ok() {
        check(name)?;
        if run(pod(&["inspect", "--format", "{{.Image}}", name]), "")?.trim_start_matches("sha256:")
            != image
        {
            return Err("Unexpected image version");
        }
        if run(
            pod(&["inspect", "--format", "{{.State.Running}}", name]),
            "",
        )? != "true"
        {
            lifecycle(name, "start")?;
        }
        return Ok(());
    }
    let mut c = pod(&[
        "run",
        "--detach",
        "--pull=never",
        "--name",
        name,
        "--network",
        "hx-net",
        "--label",
        "hanoryx.managed=v1",
        "--restart=unless-stopped",
        "--memory",
        "512m",
        "--cpus",
        "1",
        "--pids-limit",
        "128",
        "--log-driver=none",
    ]);
    for (k, v) in env {
        c.args(["--env", k]).env(k, v);
    }
    c.args(flags).arg(image).args(args);
    run(c, "").map_err(|_| "Container creation failed. Check images and capacity.")?;
    Ok(())
}
fn port(name: &str, internal: &str) -> Result<u16> {
    run(pod(&["port", name, internal]), "")?
        .strip_prefix("127.0.0.1:")
        .and_then(|v| v.parse().ok())
        .ok_or("Missing private port")
}
pub fn wait(mut probe: impl FnMut() -> bool) -> Result<()> {
    for _ in 0..60 {
        if probe() {
            return Ok(());
        }
        sleep(Duration::from_millis(400));
    }
    Err("Service did not become ready")
}
fn sql(
    database: &str,
    statement: &str,
    vars: &[(&str, &str)],
    env: &[(&str, &str)],
) -> Result<String> {
    let mut c = pod(&["exec", "-i"]);
    for (k, v) in env {
        c.args(["--env", k]).env(k, v);
    }
    c.args([
        "hx-db",
        "psql",
        "-XAtq",
        "-U",
        "postgres",
        "-d",
        database,
        "-v",
        "ON_ERROR_STOP=1",
    ]);
    for (k, v) in vars {
        c.arg("-v").arg(format!("{k}={v}"));
    }
    run(c, statement).map_err(|_| "Database setup failed")
}
pub fn meta_header(b: &Binding) -> Result<String> {
    let mut c = Command::new("openssl");
    c.args([
        "enc",
        "-aes-256-cbc",
        "-md",
        "md5",
        "-a",
        "-A",
        "-pass",
        "env:HX_META_KEY",
    ])
    .env("HX_META_KEY", secret("meta.key")?);
    run(c, &b.uri("sql", &b.sql))
}
pub fn disks() -> Result<String> {
    let mut c = Command::new("df");
    c.args(["-Pk", "/", "/srv/storage"]);
    run(c, "")
}
pub fn provision(b: &mut Binding, service: Service, client: &Client) -> Result<()> {
    let db = &b.db;
    if disks()?.lines().skip(1).any(|line| {
        line.split_whitespace()
            .nth(3)
            .and_then(|n| n.parse::<u64>().ok())
            .unwrap_or(0)
            < 2_097_152
    }) {
        return Err("Free at least 2 GiB on each filesystem");
    }
    if service != Service::Database && b.meta.is_none() {
        return Err("Enable Database first");
    }
    let name = b.container(service);
    let issuer = b.issuer();
    match service {
        Service::Database => {
            if run(pod(&["network", "exists", "hx-net"]), "").is_err() {
                run(pod(&["network", "create", "hx-net"]), "")?;
            }
            ensure(
                "hx-db",
                POSTGRES,
                &[
                    ("POSTGRES_PASSWORD", &secret("postgres.key")?),
                    ("POSTGRES_INITDB_ARGS", "--auth-host=scram-sha-256"),
                ],
                &["--volume", "hx-data:/var/lib/postgresql/data"],
                &["-c", "max_connections=80", "-c", "shared_buffers=64MB"],
            )?;
            wait(|| sql("postgres", "SELECT 1", &[], &[]).is_ok())?;
            sql(
                "postgres",
                "REVOKE CONNECT ON DATABASE postgres, template1 FROM PUBLIC;",
                &[],
                &[],
            )?;
            sql(
                "postgres",
                include_str!("database.sql"),
                &[("project", db), ("issuer", &issuer)],
                &[
                    ("HX_ADMIN_PASSWORD", &b.sql),
                    ("HX_AUTH_PASSWORD", &b.auth_password),
                    ("HX_REST_PASSWORD", &b.rest_password),
                    ("HX_STORAGE_PASSWORD", &b.storage_password),
                ],
            )?;
            ensure(
                "hx-meta",
                META,
                &[
                    ("CRYPTO_KEY", &secret("meta.key")?),
                    ("PG_META_PORT", "8080"),
                    ("PG_META_DB_URL", "postgresql://unbound@hx-db:5432/postgres"),
                ],
                &["-p", "127.0.0.1::8080"],
                &[],
            )?;
            b.meta = Some(port("hx-meta", "8080")?);
        }
        Service::Auth => {
            ensure(
                &name,
                AUTH,
                &[
                    ("API_EXTERNAL_URL", &issuer),
                    ("GOTRUE_API_HOST", "0.0.0.0"),
                    ("GOTRUE_API_PORT", "9999"),
                    ("GOTRUE_DB_DRIVER", "postgres"),
                    ("GOTRUE_DB_NAMESPACE", "auth"),
                    ("GOTRUE_DB_DATABASE_URL", &b.uri("auth", &b.auth_password)),
                    ("GOTRUE_DB_MAX_POOL_SIZE", "3"),
                    ("GOTRUE_DB_MAX_IDLE_POOL_SIZE", "2"),
                    ("GOTRUE_SITE_URL", &b.url()),
                    ("GOTRUE_DISABLE_SIGNUP", "true"),
                    ("GOTRUE_EXTERNAL_EMAIL_ENABLED", "true"),
                    ("GOTRUE_MAILER_AUTOCONFIRM", "false"),
                    ("GOTRUE_JWT_ISSUER", &issuer),
                    ("GOTRUE_JWT_AUD", db),
                    ("GOTRUE_JWT_DEFAULT_GROUP_NAME", &format!("{db}_user")),
                    ("GOTRUE_JWT_ADMIN_ROLES", &format!("{db}_auth_admin")),
                    ("GOTRUE_JWT_EXP", "900"),
                    ("GOTRUE_JWT_SECRET", &b.key),
                ],
                &["-p", "127.0.0.1::9999"],
                &[],
            )?;
            b.auth = Some(port(&name, "9999")?);
        }
        Service::Rest => {
            ensure(
                &name,
                REST,
                &[
                    ("PGRST_DB_URI", &b.uri("rest", &b.rest_password)),
                    ("PGRST_DB_SCHEMAS", "app"),
                    ("PGRST_DB_ANON_ROLE", &format!("{db}_anonymous")),
                    ("PGRST_DB_PRE_REQUEST", "guard.check_token"),
                    ("PGRST_DB_POOL", "3"),
                    ("PGRST_JWT_SECRET", &b.key),
                    ("PGRST_JWT_AUD", db),
                    ("PGRST_SERVER_PORT", "3000"),
                ],
                &["-p", "127.0.0.1::3000"],
                &[],
            )?;
            b.rest = Some(port(&name, "3000")?);
        }
        Service::Storage => {
            if b.auth.is_none() {
                return Err("Enable Auth first");
            }
            let dir = format!("/srv/storage/data/hanoryx-cloud/{db}");
            fs::create_dir_all(&dir).map_err(|_| "Object directory unavailable")?;
            ensure(
                &name,
                STORAGE,
                &[
                    ("DATABASE_URL", &b.uri("storage", &b.storage_password)),
                    ("DATABASE_MAX_CONNECTIONS", "3"),
                    ("AUTH_JWT_SECRET", &b.key),
                    ("ANON_KEY", &b.jwt("anonymous", 315360000)),
                    ("SERVICE_KEY", &b.jwt("objects", 315360000)),
                    ("DB_ANON_ROLE", &format!("{db}_anonymous")),
                    ("DB_AUTHENTICATED_ROLE", &format!("{db}_user")),
                    ("DB_SERVICE_ROLE", &format!("{db}_objects")),
                    ("DB_SUPER_USER", &format!("{db}_storage")),
                    ("DB_REJECT_SUPER_USER_ROLE", "true"),
                    ("DB_INSTALL_ROLES", "false"),
                    ("DB_ALLOW_MIGRATION_REFRESH", "false"),
                    ("STORAGE_BACKEND", "file"),
                    ("GLOBAL_S3_BUCKET", "hanoryx"),
                    ("FILE_STORAGE_BACKEND_PATH", "/var/lib/storage"),
                    ("STORAGE_PUBLIC_URL", &b.url()),
                    ("TENANT_ID", db),
                    ("REGION", "local"),
                    ("FILE_SIZE_LIMIT", "8388608"),
                    ("ENABLE_IMAGE_TRANSFORMATION", "false"),
                ],
                &[
                    "-p",
                    "127.0.0.1::5000",
                    "-v",
                    &format!("{dir}:/var/lib/storage:U"),
                ],
                &[],
            )?;
            b.storage = Some(port(&name, "5000")?);
        }
    }
    wait(|| b.healthy(client, service))?;
    if service == Service::Storage {
        sql(
            db,
            include_str!("storage.sql"),
            &[
                ("service", &format!("{db}_objects")),
                ("app_user", &format!("{db}_user")),
            ],
            &[],
        )?;
    }
    b.save()
}

pub fn resume() {
    let Ok(_lock) = CHANGE.lock() else { return };
    let Ok(entries) = fs::read_dir(".") else {
        return;
    };
    let mut started = false;
    for file in entries.flatten() {
        let path = file.path();
        if path.extension().and_then(|s| s.to_str()) != Some("json") {
            continue;
        }
        let Some(id) = path
            .file_stem()
            .and_then(|s| s.to_str())
            .and_then(|s| s.parse().ok())
        else {
            continue;
        };
        let Ok(b) = Binding::load(id) else { continue };
        if b.meta.is_none() {
            continue;
        }
        if !started {
            for name in ["hx-db", "hx-meta"] {
                if let Err(error) = lifecycle(name, "start") {
                    eprintln!("{name}: {error}");
                }
            }
            started = true;
        }
        for s in [Service::Auth, Service::Rest, Service::Storage] {
            if b.port(s).is_some()
                && !b.stopped.contains(&s)
                && let Err(error) = lifecycle(&b.container(s), "start")
            {
                eprintln!("{}: {error}", b.container(s));
            }
        }
    }
}

pub fn usage(id: Uuid) -> Result<Value> {
    let project = format!("hx-p{}-", id.simple());
    let app = format!("hx-app-{id}");
    let raw = run(
        pod(&[
            "stats",
            "--no-stream",
            "--format",
            "{{.Name}}|{{.CPU}}|{{.MemUsage}}|{{.PIDs}}",
        ]),
        "",
    )?;
    let mut rows = vec![];
    for line in raw.lines() {
        let columns: Vec<_> = line.split('|').collect();
        if let [name, cpu, memory, tasks] = columns.as_slice() {
            let service = match *name {
                n if n == app => "Application",
                "hx-db" => "Shared PostgreSQL",
                "hx-meta" => "Shared metadata",
                n => match n.strip_prefix(&project) {
                    Some(s) => s,
                    None => continue,
                },
            };
            let cpu = cpu
                .parse::<f64>()
                .ok()
                .map(|number| format!("{number:.2}%"));
            rows.push(json!({"service":service,"cpu":cpu,"memory":memory,"tasks":tasks}));
        }
    }
    Ok(json!(rows))
}
