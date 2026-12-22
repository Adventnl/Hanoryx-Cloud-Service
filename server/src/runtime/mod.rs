mod gateway;
mod host;
mod machine;
mod resources;
mod uploads;
mod web;
use axum::{
    Json, Router,
    extract::{DefaultBodyLimit, Path, State},
    http::{HeaderMap, StatusCode},
    routing::post,
};
use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD as B64};
use hmac::{Hmac, Mac};
use reqwest::blocking::Client;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sha2::Sha256;
use std::{
    fs,
    io::Read,
    sync::{Arc, Mutex},
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use subtle::ConstantTimeEq;
use uuid::Uuid;
type Result<T> = std::result::Result<T, &'static str>;
type Signature = Hmac<Sha256>;
fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_secs()
}
fn random() -> String {
    format!("{}{}", Uuid::new_v4().simple(), Uuid::new_v4().simple())
}
fn atomic(path: &str, data: &[u8]) -> Result<()> {
    let tmp = format!("{path}.{}", Uuid::new_v4());
    fs::write(&tmp, data)
        .and_then(|_| fs::rename(tmp, path))
        .map_err(|_| "Cannot save runtime state")
}
fn secret(path: &str) -> Result<String> {
    if !fs::exists(path).map_err(|_| "Key inaccessible")? {
        atomic(path, random().as_bytes())?;
    }
    fs::read_to_string(path).map_err(|_| "Key unavailable")
}
#[derive(Clone, Copy, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Service {
    Database,
    Auth,
    Rest,
    Storage,
}
const CONTAINER_FIELDS: &str = include_str!("../../../src/live/container-fields.json");
fn one() -> u8 {
    1
}
fn grace() -> u8 {
    5
}
fn restart() -> String {
    "unless-stopped".into()
}
impl AppConfig {
    fn validate(&self) -> Result<()> {
        let registry: Value =
            serde_json::from_str(CONTAINER_FIELDS).map_err(|_| "Invalid field registry")?;
        let values = json!(self);
        for (name, field) in registry["fields"].as_object().unwrap() {
            if let Some(choices) = field["choices"].as_array()
                && !choices.contains(&values[name])
            {
                return Err(
                    "Unsupported container setting. Check memory, CPU, restart policy and stop grace period.",
                );
            }
        }
        if self.probe_path.len() > 160
            || (!self.probe_path.is_empty()
                && (!self.probe_path.starts_with('/')
                    || !self
                        .probe_path
                        .bytes()
                        .all(|b| b.is_ascii_alphanumeric() || b"/_-.".contains(&b))))
        {
            return Err("Use a simple HTTP readiness path beginning with /");
        }
        Ok(())
    }
}
#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct AppConfig {
    kind: String,
    memory: u16,
    repository: String,
    mount: String,
    ports: Vec<u16>,
    secrets: Vec<String>,
    expected: String,
    #[serde(default, rename = "configMount")]
    config_mount: Option<String>,
    #[serde(default)]
    chown: bool,
    #[serde(default)]
    udp: Vec<u16>,
    #[serde(default = "one")]
    cpu: u8,
    #[serde(default = "grace")]
    grace: u8,
    #[serde(default = "restart")]
    restart: String,
    #[serde(default, rename = "probePath")]
    probe_path: String,
}
#[derive(Deserialize, Serialize)]
#[serde(tag = "action", rename_all = "snake_case", deny_unknown_fields)]
pub enum Action {
    Activity,
    Inventory,
    BeginEnrollment,
    Enroll {
        nonce: Uuid,
    },
    Cordon {
        host: Uuid,
        enabled: bool,
    },
    Resources,
    ContainerFields,
    CreateEnvironment {
        name: String,
    },
    CreateWorkload {
        name: String,
        environment: Uuid,
        kind: resources::Kind,
    },
    Workload {
        workload: Uuid,
        request: Box<Action>,
    },
    PlanApp {
        image: String,
        port: u16,
        config: AppConfig,
    },
    ApplyApp {
        plan: Uuid,
    },
    Releases,
    PromoteApp {
        source: Uuid,
        release: Uuid,
        expected: String,
    },
    RevertApp {
        release: Uuid,
        expected: String,
    },
    Upload {
        files: Vec<uploads::Asset>,
        expected: Option<Uuid>,
    },
    Uploads,
    DeleteArtifact {
        upload: Uuid,
    },
    CancelUpload {
        upload: Uuid,
    },
    Publish {
        upload: Uuid,
    },
    Hosting,
    RuntimeLogs,
    InspectRepo {
        repository: String,
        site: bool,
    },
    InstallApp {
        image: String,
        port: Option<u16>,
        config: Option<AppConfig>,
    },
    CheckUpdate,
    ControlApp {
        command: String,
    },
    Usage,
    Web,
    SetSecret {
        name: String,
        value: String,
    },
    Deploy {
        files: web::Files,
    },
    Rollback,
    Unpublish,
    Status,
    Enable {
        service: Service,
    },
    Start {
        service: Service,
    },
    Stop {
        service: Service,
    },
    Restart {
        service: Service,
    },
    Query {
        sql: String,
    },
    Tables,
    Policies,
    Users,
    CreateUser {
        email: String,
        password: String,
    },
    DeleteUser {
        user: Uuid,
    },
    DeleteBucket {
        name: String,
    },
    Buckets,
    CreateBucket {
        name: String,
    },
}
#[derive(Serialize, Deserialize)]
struct Binding {
    id: Uuid,
    db: String,
    sql: String,
    auth_password: String,
    rest_password: String,
    storage_password: String,
    key: String,
    anon: String,
    meta: Option<u16>,
    auth: Option<u16>,
    rest: Option<u16>,
    storage: Option<u16>,
    #[serde(default)]
    stopped: Vec<Service>,
}
impl Binding {
    fn load(id: Uuid) -> Result<Self> {
        let bytes = fs::read(format!("{id}.json")).map_err(|_| "Backend unavailable")?;
        let b: Self = serde_json::from_slice(&bytes).map_err(|_| "Invalid binding")?;
        if b.id != id || b.db != format!("p{}", id.simple()) {
            return Err("Incorrect project binding");
        }
        Ok(b)
    }
    fn create(id: Uuid) -> Result<Self> {
        let mut b = Self {
            id,
            db: format!("p{}", id.simple()),
            sql: random(),
            auth_password: random(),
            rest_password: random(),
            storage_password: random(),
            key: random(),
            anon: String::new(),
            meta: None,
            auth: None,
            rest: None,
            storage: None,
            stopped: vec![],
        };
        b.anon = b.jwt("anonymous", 315360000);
        b.save()?;
        Ok(b)
    }
    fn save(&self) -> Result<()> {
        atomic(
            &format!("{}.json", self.id),
            &serde_json::to_vec(self).unwrap(),
        )
    }
    fn url(&self) -> String {
        format!("http://127.0.0.1:7481/{}", self.id)
    }
    fn issuer(&self) -> String {
        format!("{}/auth/v1", self.url())
    }
    fn uri(&self, role: &str, pw: &str) -> String {
        format!(
            "postgresql://{}_{role}:{pw}@hx-db:5432/{}",
            self.db, self.db
        )
    }
    fn jwt(&self, role: &str, ttl: u64) -> String {
        let payload = json!({"iss":self.issuer(),"aud":self.db,"role":format!("{}_{role}",self.db),"exp":now()+ttl});
        let data = format!(
            "{}.{}",
            B64.encode(br#"{"alg":"HS256","typ":"JWT"}"#),
            B64.encode(payload.to_string())
        );
        let mut mac = Signature::new_from_slice(self.key.as_bytes()).unwrap();
        mac.update(data.as_bytes());
        format!("{data}.{}", B64.encode(mac.finalize().into_bytes()))
    }
    fn container(&self, s: Service) -> String {
        format!(
            "hx-{}-{}",
            self.db,
            match s {
                Service::Auth => "auth",
                Service::Rest => "rest",
                Service::Storage => "storage",
                Service::Database => "db",
            }
        )
    }
    fn port(&self, s: Service) -> Option<u16> {
        match s {
            Service::Database => self.meta,
            Service::Auth => self.auth,
            Service::Rest => self.rest,
            Service::Storage => self.storage,
        }
    }
    fn meta(&self, c: &Client, path: &str, query: Option<&str>) -> Result<Value> {
        let port = self.meta.ok_or("Enable Database first")?;
        let url = format!("http://127.0.0.1:{port}/{path}");
        let req = match query {
            Some(sql) => c.post(url).json(&json!({"query":sql,"parameters":[]})),
            None => c.get(url),
        };
        let resp = req
            .header("x-connection-encrypted", host::meta_header(self)?)
            .send()
            .map_err(|_| "Database unavailable")?;
        let ok = resp.status().is_success();
        let v: Value = serde_json::from_reader(resp.take(2_000_000))
            .map_err(|_| "Limit the result to 2 MB and retry")?;
        if !ok {
            let message = v["message"]
                .as_str()
                .unwrap_or("Query failed")
                .chars()
                .take(320)
                .collect::<String>();
            return Ok(json!({"query_error":message}));
        }
        Ok(v)
    }
    fn healthy(&self, c: &Client, s: Service) -> bool {
        let Some(port) = self.port(s) else {
            return false;
        };
        let path = match s {
            Service::Database => {
                return self
                    .meta(
                        c,
                        "query",
                        Some("select current_database() as db,current_user as role"),
                    )
                    .is_ok_and(|v| {
                        v[0]["db"] == self.db && v[0]["role"] == format!("{}_sql", self.db)
                    });
            }
            Service::Rest => "",
            Service::Auth => "health",
            Service::Storage => "status",
        };
        c.get(format!("http://127.0.0.1:{port}/{path}"))
            .timeout(Duration::from_secs(2))
            .send()
            .is_ok_and(|r| r.status().is_success())
    }
    fn status(&self, c: &Client) -> Value {
        let mut services = json!({});
        for s in [
            Service::Database,
            Service::Auth,
            Service::Rest,
            Service::Storage,
        ] {
            if self.port(s).is_some() {
                services[serde_json::to_value(s).unwrap().as_str().unwrap()] =
                    json!(if self.healthy(c, s) {
                        "ready"
                    } else if self.stopped.contains(&s) {
                        "stopped"
                    } else {
                        "degraded"
                    });
            }
        }
        json!({"services":services,"database":self.db,"role":format!("{}_sql",self.db),"url":self.url(),"anon":self.anon,"disks":host::disks().ok(),"observed":now()})
    }
    fn remove(&self, c: &Client, auth: bool, resource: &str) -> Result<Value> {
        let (port, role, path) = if auth {
            (self.auth, "auth_admin", "admin/users")
        } else {
            (self.storage, "objects", "bucket")
        };
        let url = format!(
            "http://127.0.0.1:{}/{path}/{resource}",
            port.ok_or("Service is disabled")?
        );
        let r = c
            .delete(url)
            .bearer_auth(self.jwt(role, 60))
            .send()
            .map_err(|_| "Service unavailable")?;
        if !r.status().is_success() {
            return Err("Deletion failed. Check the user or empty the bucket first.");
        }
        Ok(json!({"deleted":true}))
    }
    fn admin(&self, c: &Client, auth: bool, body: Option<Value>) -> Result<Value> {
        let (port, role, path) = if auth {
            (self.auth, "auth_admin", "admin/users")
        } else {
            (self.storage, "objects", "bucket")
        };
        let url = format!(
            "http://127.0.0.1:{}/{path}",
            port.ok_or("Service is disabled")?
        );
        let req = match &body {
            None => c.get(url),
            Some(v) => c.post(url).json(v),
        };
        let resp = req
            .bearer_auth(self.jwt(role, 60))
            .send()
            .map_err(|_| "Service unavailable")?;
        if !resp.status().is_success() {
            return Err("Request rejected. Check for duplicate names or invalid details.");
        }
        if body.is_some() {
            return Ok(json!({"created":true}));
        }
        let v: Value = resp.json().map_err(|_| "Invalid service response")?;
        let rows = if auth { &v["users"] } else { &v };
        Ok(Value::Array(rows.as_array().ok_or("Unexpected list response")?.iter().map(|row|if auth{json!({"id":row["id"],"email":row["email"],"last_sign_in":row["last_sign_in_at"]})}else{json!({"name":row["name"],"public":row["public"]})}).collect()))
    }
}
static CHANGE: Mutex<()> = Mutex::new(());
// Bound lock storage while allowing independent site transfers in parallel.
// Secret rotation and OCI cutover for the same target must never interleave.
static RESOURCE_LOCKS: [Mutex<()>; 256] = [const { Mutex::new(()) }; 256];
fn resource_lock(id: Uuid) -> Result<std::sync::MutexGuard<'static, ()>> {
    RESOURCE_LOCKS[id.as_bytes()[0] as usize]
        .lock()
        .map_err(|_| "Resource lock unavailable")
}
fn hosting_command(id: Uuid) -> std::process::Command {
    let mut cmd = std::process::Command::new("timeout");
    cmd.args([
        "-k",
        "3",
        "125",
        "/opt/hanoryx-cloud/runtime/hosting.py",
        &id.to_string(),
    ]);
    cmd
}
fn hosting_output(mut cmd: std::process::Command) -> Result<Value> {
    let out = cmd.output().map_err(|_| "Hosting unavailable")?;
    match out.status.code() {
        Some(0) => serde_json::from_slice(&out.stdout).map_err(|_| "Invalid hosting response"),
        Some(3) => Err("Deployment changed. Refresh before replacing it."),
        Some(5) => {
            Err("Continuous deployment controls this resource. Create a separate named workload.")
        }
        Some(6) => Err(
            "Readiness failed. The candidate was removed. Check the image, HTTP path and startup time.",
        ),
        Some(7) => {
            Err("Review the image, mounts, listener ranges, secret names and runtime policy.")
        }
        Some(4) => Err("Image unavailable. Check the registry, tag and Linux amd64 support."),
        _ => Err("Hosting operation failed. Refresh status before retrying."),
    }
}
fn dispatch(id: Uuid, a: Action) -> Result<Value> {
    use Action::*;
    let c = Client::builder()
        .no_proxy()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(10))
        .build()
        .unwrap();
    if matches!(
        a,
        InstallApp { .. } | ApplyApp { .. } | Deploy { .. } | Publish { .. } | Enable { .. }
    ) {
        machine::placement()?;
    }
    match a {
        PromoteApp { .. } => return Err("Choose a named target workload"),
        ContainerFields => {
            return serde_json::from_str(CONTAINER_FIELDS).map_err(|_| "Registry unavailable");
        }
        Inventory | BeginEnrollment | Enroll { .. } | Cordon { .. } => return machine::handle(a),
        Workload { workload, request } => return resources::scoped(id, workload, *request),
        Resources | CreateWorkload { .. } | CreateEnvironment { .. } => {
            return resources::catalog(id, a);
        }
        InstallApp {
            image,
            port,
            config,
        } => {
            // Existing CLI requests use the same provider plan and versioned bindings.
            let config = config.unwrap_or_else(|| AppConfig {
                kind: "service".into(),
                memory: 512,
                repository: String::new(),
                mount: "/data".into(),
                ports: vec![],
                secrets: vec![],
                expected: String::new(),
                config_mount: None,
                chown: false,
                udp: vec![],
                cpu: one(),
                grace: grace(),
                restart: restart(),
                probe_path: String::new(),
            });
            let saved = resources::release(
                id,
                PlanApp {
                    image,
                    port: port.unwrap_or(0),
                    config,
                },
            )?;
            let plan =
                serde_json::from_value(saved["id"].clone()).map_err(|_| "Plan unavailable")?;
            return dispatch(id, ApplyApp { plan });
        }
        PlanApp { .. } | ApplyApp { .. } | Releases | RevertApp { .. } => {
            return resources::release(id, a);
        }
        Upload { .. } | Uploads | DeleteArtifact { .. } | CancelUpload { .. } | Publish { .. } => {
            return web::handle(id, a, &c);
        }
        _ => (),
    }
    let _lock = if matches!(
        a,
        Enable { .. } | Start { .. } | Stop { .. } | Restart { .. }
    ) {
        Some(CHANGE.lock().map_err(|_| "Restart runtime")?)
    } else {
        None
    };
    if matches!(
        a,
        Web | SetSecret { .. } | Deploy { .. } | Rollback | Unpublish
    ) {
        return web::handle(id, a, &c);
    }
    if let InspectRepo { repository, site } = &a {
        if repository.len() > 160 {
            return Err("Enter a public GitHub owner/repository");
        }
        let mut cmd = std::process::Command::new("timeout");
        cmd.args([
            "-k",
            "2",
            "40",
            "/opt/hanoryx-cloud/runtime/repository.py",
            repository,
            if *site { "site" } else { "inspect" },
        ]);
        let raw = host::run(cmd, "").map_err(|_| "Cannot inspect this public repository. Check the URL or supply an image or files manually.")?;
        return serde_json::from_str(&raw).map_err(|_| "Invalid repository response");
    }
    if matches!(a, Hosting | RuntimeLogs | CheckUpdate | ControlApp { .. }) {
        let mut cmd = hosting_command(id);
        match &a {
            RuntimeLogs => {
                cmd.arg("logs");
            }
            Hosting => {
                cmd.arg("status");
            }
            CheckUpdate => {
                cmd.arg("check");
            }
            ControlApp { command } if matches!(command.as_str(), "start" | "stop" | "restart") => {
                cmd.arg(command);
            }
            _ => return Err("Unsupported app command"),
        }
        return hosting_output(cmd);
    }
    if matches!(a, Usage) {
        return host::usage(id);
    }
    let mut b = if !fs::exists(format!("{id}.json")).map_err(|_| "State unavailable")? {
        match a {
            Status => {
                return Ok(json!({"services":{},"disks":host::disks().ok(),"observed":now()}));
            }
            Enable {
                service: Service::Database,
            } => Binding::create(id)?,
            _ => return Err("Enable Database first"),
        }
    } else {
        Binding::load(id)?
    };
    match a {
        ContainerFields
        | Inventory
        | BeginEnrollment
        | Enroll { .. }
        | Cordon { .. }
        | Resources
        | CreateWorkload { .. }
        | CreateEnvironment { .. }
        | Workload { .. }
        | PlanApp { .. }
        | ApplyApp { .. }
        | Releases
        | PromoteApp { .. }
        | RevertApp { .. }
        | Upload { .. }
        | Uploads
        | DeleteArtifact { .. }
        | CancelUpload { .. }
        | Publish { .. }
        | Web
        | SetSecret { .. }
        | Deploy { .. }
        | Rollback
        | Unpublish => unreachable!(),
        InspectRepo { .. }
        | Hosting
        | RuntimeLogs
        | InstallApp { .. }
        | CheckUpdate
        | ControlApp { .. }
        | Usage
        | Activity => return Err("Request history through the control plane"),
        Status => (),
        Enable { service } => host::provision(&mut b, service, &c)?,
        Start { service } | Stop { service } | Restart { service } => {
            if service == Service::Database || b.port(service).is_none() {
                return Err("Choose an enabled project service");
            }
            let op = match a {
                Start { .. } => "start",
                Stop { .. } => "stop",
                _ => "restart",
            };
            host::lifecycle(&b.container(service), op)?;
            b.stopped.retain(|s| *s != service);
            if op == "stop" {
                b.stopped.push(service);
            }
            b.save()?;
            if op != "stop" {
                host::wait(|| b.healthy(&c, service))?;
            }
        }
        Query { sql } => {
            if sql.trim().is_empty() || sql.len() > 65536 {
                return Err("Enter up to 64 KiB of SQL");
            }
            let result = b.meta(&c, "query", Some(&sql))?;
            if b.rest.is_some()
                && result.get("query_error").is_none()
                && sql.split_whitespace().any(|word| {
                    matches!(
                        word.to_ascii_lowercase().as_str(),
                        "create" | "alter" | "drop" | "grant" | "revoke"
                    )
                })
            {
                b.meta(&c, "query", Some("NOTIFY pgrst, 'reload schema'"))?;
            }
            return Ok(result);
        }
        Tables => return b.meta(&c, "tables?included_schemas=app", None),
        Policies => return b.meta(&c, "policies?included_schemas=app", None),
        Users => return b.admin(&c, true, None),
        CreateUser { email, password } => {
            if !(8..=128).contains(&password.len()) || email.len() > 254 {
                return Err("Check email and use an 8–128 byte password");
            }
            return b.admin(
                &c,
                true,
                Some(json!({"email":email,"password":password,"email_confirm":true})),
            );
        }
        DeleteUser { user } => return b.remove(&c, true, &user.to_string()),
        DeleteBucket { ref name }
            if !name.is_empty() && name.bytes().all(|v| v.is_ascii_alphanumeric() || v == b'-') =>
        {
            return b.remove(&c, false, name);
        }
        DeleteBucket { .. } => return Err("Invalid bucket name"),
        Buckets => return b.admin(&c, false, None),
        CreateBucket { name } => {
            if name.is_empty()
                || name.len() > 63
                || !name.bytes().all(|v| v.is_ascii_alphanumeric() || v == b'-')
            {
                return Err("Use 1–63 letters, numbers or hyphens");
            }
            return b.admin(
                &c,
                false,
                Some(json!({"id":name,"name":name,"public":false})),
            );
        }
    }
    Ok(b.status(&c))
}
async fn receipt(
    State(key): State<Arc<String>>,
    Path((project, job)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
) -> StatusCode {
    if !headers
        .get("authorization")
        .is_some_and(|v| bool::from(v.as_bytes().ct_eq(format!("Bearer {key}").as_bytes())))
    {
        return StatusCode::UNAUTHORIZED;
    }
    match fs::read_to_string(format!("receipts/{project}/{job}")).as_deref() {
        Ok("completed") => StatusCode::OK,
        Ok("failed") => StatusCode::CONFLICT,
        _ => StatusCode::NOT_FOUND,
    }
}
async fn manage(
    State(key): State<Arc<String>>,
    Path(id): Path<Uuid>,
    headers: HeaderMap,
    Json(a): Json<Action>,
) -> (StatusCode, Json<Value>) {
    if !headers
        .get("authorization")
        .is_some_and(|v| bool::from(v.as_bytes().ct_eq(format!("Bearer {key}").as_bytes())))
    {
        return (StatusCode::UNAUTHORIZED, Json(json!({})));
    }
    let job = headers
        .get("x-operation-id")
        .and_then(|v| v.to_str().ok()?.parse::<Uuid>().ok());
    match tokio::task::spawn_blocking(move || {
        let result = dispatch(id, a);
        if let Some(job) = job {
            let outcome = if result
                .as_ref()
                .is_ok_and(|v| v.get("query_error").is_none())
            {
                "completed"
            } else {
                "failed"
            };
            if fs::create_dir_all(format!("receipts/{id}")).is_err()
                || atomic(&format!("receipts/{id}/{job}"), outcome.as_bytes()).is_err()
            {
                eprintln!("Unable to record outcome of {job}");
            }
        }
        result
    })
    .await
    .unwrap_or(Err("Host operation interrupted"))
    {
        Ok(v) => (StatusCode::OK, Json(v)),
        Err(message) => (
            StatusCode::BAD_GATEWAY,
            Json(json!({"error":{"message":message}})),
        ),
    }
}
async fn chunk(
    State(key): State<Arc<String>>,
    Path((project, id, upload, file, offset)): Path<(Uuid, Uuid, Uuid, usize, u64)>,
    headers: HeaderMap,
    body: axum::body::Bytes,
) -> (StatusCode, Json<Value>) {
    if !headers
        .get("authorization")
        .is_some_and(|v| bool::from(v.as_bytes().ct_eq(format!("Bearer {key}").as_bytes())))
    {
        return (StatusCode::UNAUTHORIZED, Json(json!({})));
    }
    match tokio::task::spawn_blocking(move || {
        uploads::append(project, id, upload, file, offset, &body)
    })
    .await
    .unwrap_or(Err("Chunk interrupted"))
    {
        Ok(data) => (StatusCode::OK, Json(data)),
        Err(message) => (
            StatusCode::CONFLICT,
            Json(json!({"error":{"message":message}})),
        ),
    }
}
pub async fn serve(token: String) -> std::io::Result<()> {
    let api = Router::new()
        .route("/{id}", post(manage))
        .route("/{project}/receipt/{job}", axum::routing::get(receipt))
        .route(
            "/{project}/uploads/{id}/{upload}/{file}/{offset}",
            axum::routing::put(chunk).layer(DefaultBodyLimit::max(1048576)),
        )
        .layer(DefaultBodyLimit::max(2_000_000))
        .with_state(Arc::new(token));
    tokio::task::spawn_blocking(host::resume);
    tokio::task::spawn_blocking(|| {
        let Ok(entries) = fs::read_dir(".") else {
            return;
        };
        for entry in entries.flatten() {
            let name = entry.file_name();
            if let Some(id) = name
                .to_str()
                .and_then(|v| v.strip_prefix("hx-app-"))
                .and_then(|v| v.strip_suffix(".cutover"))
                .and_then(|v| v.parse::<Uuid>().ok())
            {
                if !hosting_command(id)
                    .arg("recover")
                    .output()
                    .is_ok_and(|o| o.status.success())
                {
                    eprintln!("Check interrupted cutover for {id}");
                }
            }
        }
    });
    let admin = tokio::net::TcpListener::bind("127.0.0.1:7482").await?;
    let data = tokio::net::TcpListener::bind("127.0.0.1:7481").await?;
    let sites = tokio::net::TcpListener::bind("127.0.0.1:7483").await?;
    tokio::try_join!(
        async {
            axum::serve(
                sites,
                Router::new()
                    .fallback(axum::routing::get(web::serve))
                    .layer(tower_http::compression::CompressionLayer::new()),
            )
            .await
        },
        async { axum::serve(admin, api).await },
        async { axum::serve(data, gateway::routes()).await }
    )?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn config() -> AppConfig {
        serde_json::from_value(json!({
            "kind":"service","memory":512,"repository":"","mount":"/data",
            "ports":[],"secrets":[],"expected":""
        }))
        .unwrap()
    }

    #[test]
    fn legacy_config_gets_registry_defaults() {
        let cfg = config();
        cfg.validate().unwrap();
        let values = json!(cfg);
        let registry: Value = serde_json::from_str(CONTAINER_FIELDS).unwrap();
        for (name, definition) in registry["fields"].as_object().unwrap() {
            assert_eq!(values[name], definition["default"], "{name}");
        }
    }

    #[test]
    fn reject_invalid_settings_before_image_resolution() {
        let mut cfg = config();
        cfg.cpu = 0;
        assert!(cfg.validate().is_err());
        cfg.cpu = 2;
        cfg.probe_path = "/status?token=example".into();
        assert!(cfg.validate().is_err());
        cfg.probe_path = "/healthz/live".into();
        cfg.validate().unwrap();
        let mut unknown = json!(cfg);
        unknown["privileged"] = json!(true);
        assert!(serde_json::from_value::<AppConfig>(unknown).is_err());
    }

    #[test]
    fn static_path_policy() {
        assert_eq!(web::mime("nested/image.png"), Some("image/png"));
        for bad in [
            "../a.js",
            "/root.html",
            "a//b.js",
            ".env",
            "x/.a.png",
            "a\\b.js",
            "api.php",
            "x%2Findex.html",
        ] {
            assert_eq!(web::mime(bad), None);
        }
    }
}
