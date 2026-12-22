use super::*;
use axum::{
    http::Uri,
    response::{IntoResponse, Response},
};
use sha2::Digest;
use std::{collections::BTreeMap, process::Command};

static STAGE_KEY: std::sync::LazyLock<String> = std::sync::LazyLock::new(random);
pub type Files = BTreeMap<String, String>;
#[derive(Serialize, Deserialize, Default)]
struct Site {
    active: Option<Uuid>,
    previous: Option<Uuid>,
    updated: u64,
    secrets: BTreeMap<String, u64>,
}
fn dir(id: Uuid) -> String {
    format!("web/{id}")
}
fn load(id: Uuid) -> Result<Site> {
    match fs::read(format!("{}/site.json", dir(id))) {
        Ok(v) => serde_json::from_slice(&v).map_err(|_| "Invalid site record"),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Site::default()),
        Err(_) => Err("Site directory unavailable"),
    }
}
pub(super) fn mime(path: &str) -> Option<&'static str> {
    if path.len() > 160
        || path.split('/').any(|part| {
            part.is_empty()
                || part.starts_with('.')
                || !part
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b"-_.".contains(&b))
        })
    {
        return None;
    }
    match path.rsplit_once('.')?.1 {
        "html" => Some("text/html; charset=utf-8"),
        "js" | "mjs" => Some("text/javascript"),
        "css" => Some("text/css"),
        "json" => Some("application/json"),
        "svg" => Some("image/svg+xml"),
        "ico" => Some("image/x-icon"),
        "png" => Some("image/png"),
        "jpg" | "jpeg" => Some("image/jpeg"),
        "gif" => Some("image/gif"),
        "webp" => Some("image/webp"),
        "avif" => Some("image/avif"),
        "woff2" => Some("font/woff2"),
        "wasm" => Some("application/wasm"),
        "pdf" => Some("application/pdf"),
        "mp4" => Some("video/mp4"),
        "bin" => Some("application/octet-stream"),
        "txt" => Some("text/plain"),
        _ => None,
    }
}
fn artifact(id: Uuid, rev: Uuid) -> Result<Files> {
    let bytes = fs::read(format!("{}/{rev}.json", dir(id))).map_err(|_| "Release missing")?;
    serde_json::from_slice(&bytes).map_err(|_| "Release damaged")
}
fn credential(id: Uuid, key: &str, op: &str, input: &str) -> Result<String> {
    let mut cmd = Command::new("timeout");
    cmd.args([
        "6",
        "systemd-creds",
        "--user",
        &format!("--name={id}-{key}"),
        op,
        "-",
        "-",
    ]);
    host::run(cmd, input).map_err(|_| "Credential store unavailable")
}
fn read_secret(id: Uuid, key: &str, version: u64) -> Result<String> {
    let enc = fs::read_to_string(format!("{}/{key}-{version}.cred", dir(id)))
        .map_err(|_| "Missing credential")?;
    credential(id, key, "decrypt", &enc)
}
pub(super) fn versions(id: Uuid) -> Result<BTreeMap<String, u64>> {
    Ok(load(id)?.secrets)
}
pub(super) fn versioned_binding(id: Uuid, key: &str, version: u64) -> Result<String> {
    if key == "SITE_PASSWORD"
        || !key
            .bytes()
            .all(|b| b.is_ascii_uppercase() || b.is_ascii_digit() || b == b'_')
    {
        return Err("Invalid secret name");
    }
    read_secret(id, key, version)
}
fn asset(id: Uuid, rev: Uuid, path: &str) -> Result<Vec<u8>> {
    if let Ok(files) = artifact(id, rev) {
        return files
            .get(path)
            .map(|s| s.as_bytes().to_vec())
            .ok_or("Missing asset");
    }
    uploads::asset(id, rev, path)
}
fn response(id: Uuid, site: &Site) -> Value {
    json!({"active":site.active,"previous":site.previous,"updated":site.updated,"secrets":site.secrets,"url":format!("http://{id}.localhost:7483/"),"files":site.active.and_then(|rev|artifact(id,rev).ok()).map(|f|f.into_keys().collect::<Vec<_>>()).or_else(||site.active.and_then(|rev|uploads::paths(id,rev).ok()))})
}
pub fn handle(id: Uuid, action: Action, c: &Client) -> Result<Value> {
    let _lock = resource_lock(id)?;
    let mut site = load(id)?;
    if matches!(action, Action::Web) {
        return Ok(response(id, &site));
    }
    let base = dir(id);
    fs::create_dir_all(&base).map_err(|_| "Site directory unavailable")?;
    let check = matches!(
        action,
        Action::Deploy { .. } | Action::Rollback | Action::Publish { .. }
    );
    match action {
        Action::Upload { .. }
        | Action::Uploads
        | Action::DeleteArtifact { .. }
        | Action::CancelUpload { .. } => {
            return uploads::manage(id, action, site.active, site.previous);
        }
        Action::Publish { upload } => {
            uploads::verify(id, upload, site.active)?;
            site.previous = site.active.replace(upload);
        }
        Action::SetSecret { name, value } => {
            if name.is_empty()
                || name.len() > 48
                || !name
                    .bytes()
                    .all(|v| v.is_ascii_uppercase() || v.is_ascii_digit() || v == b'_')
                || value.trim() != value
                || value.is_empty()
                || value.len() > 4096
            {
                return Err("Check the secret name and value");
            }
            if name == "SITE_PASSWORD"
                && (value.len() < 12 || !value.bytes().all(|b| b.is_ascii_graphic()))
            {
                return Err("Use at least 12 printable ASCII characters without spaces");
            }
            let next = site.secrets.get(&name).copied().unwrap_or(0) + 1;
            let enc = credential(id, &name, "encrypt", &value)?;
            if credential(id, &name, "decrypt", &enc)? != value {
                return Err("Credential verification failed");
            }
            atomic(&format!("{base}/{name}-{next}.cred"), enc.as_bytes())?;
            site.secrets.insert(name, next);
        }
        Action::Deploy { files } => {
            if files.len() > 100
                || files.get("index.html").is_none_or(|s| s.trim().is_empty())
                || files.keys().any(|p| mime(p).is_none())
            {
                return Err("Include index.html and up to 99 text assets with safe paths");
            }
            let rev = Uuid::new_v4();
            atomic(
                &format!("{base}/{rev}.json"),
                &serde_json::to_vec(&files).unwrap(),
            )?;
            site.previous = site.active.replace(rev);
        }
        Action::Rollback => {
            if site.previous.is_none() {
                return Err("No previous release");
            }
            std::mem::swap(&mut site.active, &mut site.previous)
        }
        Action::Unpublish => {
            site.previous = site.active.take();
        }
        _ => return Err("Unsupported site action"),
    }
    if check && let Some(rev) = site.active {
        let password = read_secret(
            id,
            "SITE_PASSWORD",
            *site
                .secrets
                .get("SITE_PASSWORD")
                .ok_or("Set SITE_PASSWORD first")?,
        )?;
        let r = c
            .get("http://127.0.0.1:7483/")
            .header("host", format!("{id}.localhost:7483"))
            .header("x-hanoryx-stage", rev.to_string())
            .header("x-stage-key", STAGE_KEY.as_str())
            .basic_auth("preview", Some(password))
            .send()
            .map_err(|_| "Preview unavailable")?;
        if !r.status().is_success()
            || r.bytes().map_err(|_| "Preview failed")?.as_ref()
                != asset(id, rev, "index.html")?.as_slice()
        {
            return Err("Release health check failed");
        }
    }
    site.updated = now();
    atomic(
        &format!("{base}/site.json"),
        &serde_json::to_vec(&site).unwrap(),
    )?;
    Ok(response(id, &site))
}
pub async fn serve(headers: HeaderMap, uri: Uri) -> Response {
    tokio::task::spawn_blocking(move || {
        let id = headers
            .get("host")?
            .to_str()
            .ok()?
            .strip_suffix(".localhost:7483")?
            .parse::<Uuid>()
            .ok()?;
        let site = load(id).ok()?;
        let revision = if let Some(h) = headers.get("x-hanoryx-stage") {
            if !bool::from(
                headers
                    .get("x-stage-key")?
                    .as_bytes()
                    .ct_eq(STAGE_KEY.as_bytes()),
            ) {
                return None;
            }
            h.to_str().ok()?.parse().ok()?
        } else {
            site.active?
        };
        let key = read_secret(id, "SITE_PASSWORD", *site.secrets.get("SITE_PASSWORD")?).ok()?;
        let expected = format!(
            "Basic {}",
            base64::engine::general_purpose::STANDARD.encode(format!("preview:{key}"))
        );
        if !headers.get("authorization").is_some_and(|v| {
            bool::from(Sha256::digest(v.as_bytes()).ct_eq(&Sha256::digest(expected.as_bytes())))
        }) {
            return Some(
                (
                    StatusCode::UNAUTHORIZED,
                    [("www-authenticate", "Basic realm=\"Hanoryx\"")],
                )
                    .into_response(),
            );
        }
        let path = match uri.path() {
            "/" => "index.html",
            p => p.strip_prefix('/')?,
        };
        let content = asset(id, revision, path).ok()?;
        Some(
            (
                [
                    ("content-type", mime(path)?),
                    ("cache-control", "no-store"),
                    ("referrer-policy", "no-referrer"),
                    ("x-content-type-options", "nosniff"),
                    (
                        "content-security-policy",
                        "frame-ancestors 'none'; worker-src 'none'",
                    ),
                ],
                content,
            )
                .into_response(),
        )
    })
    .await
    .ok()
    .flatten()
    .unwrap_or_else(|| StatusCode::NOT_FOUND.into_response())
}
