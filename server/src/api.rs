use crate::store::{Store, StoreError};
use axum::{
    Json, Router,
    extract::{DefaultBodyLimit, Path, Query, Request, State, rejection::JsonRejection},
    http::{HeaderMap, HeaderValue, Method, StatusCode, header, uri::Authority},
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::{get, post},
};
use serde::Deserialize;
use serde_json::json;
use sha2::{Digest, Sha256};
use std::{net::Ipv4Addr, path::PathBuf, sync::Arc};
use subtle::ConstantTimeEq;
use tokio::signal::unix::{SignalKind, signal};
use tower_http::services::{ServeDir, ServeFile};
use uuid::Uuid;

const SESSION_COOKIE: &str = "hanoryx_owner";
const SESSION_SECONDS: i64 = 8 * 60 * 60;

struct App {
    store: Store,
    owner: [u8; 32],
    runtime: Option<String>,
}

pub async fn serve(
    port: u16,
    state: PathBuf,
    assets: PathBuf,
    owner: &str,
) -> Result<(), Box<dyn std::error::Error>> {
    let index = assets.join("index.html");
    if !index.is_file() {
        return Err("Dashboard assets are missing".into());
    }
    let app = Arc::new(App {
        store: Store::open(&state)?,
        owner: hash(owner),
        runtime: std::env::var_os("CREDENTIALS_DIRECTORY")
            .map(|dir| std::fs::read_to_string(PathBuf::from(dir).join("runtime-token")))
            .transpose()?
            .map(|v| v.trim().to_owned()),
    });
    let api = Router::new()
        .route("/session", post(sign_in).delete(sign_out))
        .route("/projects", get(projects).post(create))
        .route("/operations/{id}", get(operation))
        .route(
            "/projects/{project}/uploads/{id}/{upload}/{file}/{offset}",
            axum::routing::put(chunk).layer(DefaultBodyLimit::max(1048576)),
        )
        .route(
            "/projects/{id}/backend",
            post(backend).layer(DefaultBodyLimit::max(2_000_000)),
        )
        .fallback(async || Failure::not_found())
        .layer(DefaultBodyLimit::max(4096))
        .with_state(app);
    let router = Router::new()
        .route_service("/", ServeFile::new(index))
        .route_service("/mark.webp", ServeFile::new(assets.join("mark.webp")))
        .nest_service(
            "/assets",
            ServeDir::new(assets.join("assets")).precompressed_gzip(),
        )
        .route("/healthz", get(async || Json(json!({ "status": "ok" }))))
        .nest("/api/v1", api)
        .layer(middleware::from_fn(protect));
    let mut terminate = signal(SignalKind::terminate())?;
    let listener = tokio::net::TcpListener::bind((Ipv4Addr::LOCALHOST, port)).await?;
    eprintln!("Hanoryx Cloud listening on {}", listener.local_addr()?);
    axum::serve(listener, router)
        .with_graceful_shutdown(async move {
            tokio::select! { _ = terminate.recv() => {}, _ = tokio::signal::ctrl_c() => {} }
        })
        .await?;
    Ok(())
}

async fn protect(mut request: Request, next: Next) -> Response {
    let id = Uuid::new_v4();
    let local = request
        .headers()
        .get(header::HOST)
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.parse::<Authority>().ok())
        .is_some_and(|authority| matches!(authority.host(), "localhost" | "127.0.0.1" | "[::1]"));
    let mutation = !matches!(*request.method(), Method::GET | Method::HEAD);
    let versioned_asset = request.uri().path().starts_with("/assets/");
    let mut response = if !local {
        Failure(
            StatusCode::BAD_REQUEST,
            "invalid_host",
            "Use the local SSH forwarding address.",
        )
        .into_response()
    } else if mutation
        && bearer(request.headers()).is_none()
        && text_header(request.headers(), "x-hanoryx-request") != Some("1")
    {
        Failure(
            StatusCode::FORBIDDEN,
            "missing_request_header",
            "Request verification failed.",
        )
        .into_response()
    } else {
        request.extensions_mut().insert(id);
        next.run(request).await
    };
    let caching = if versioned_asset && response.status().is_success() {
        "public, max-age=31536000, immutable"
    } else {
        "no-store"
    };
    let headers = response.headers_mut();
    headers.insert(
        "x-request-id",
        HeaderValue::from_str(&id.to_string()).expect("UUID is a header value"),
    );
    for (name, value) in [
        ("cache-control", caching),
        ("x-content-type-options", "nosniff"),
        ("referrer-policy", "no-referrer"),
        (
            "content-security-policy",
            "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
        ),
    ] {
        headers.insert(name, HeaderValue::from_static(value));
    }
    response
}

fn hash(value: &str) -> [u8; 32] {
    Sha256::digest(value.as_bytes()).into()
}

fn text_header<'a>(headers: &'a HeaderMap, key: &str) -> Option<&'a str> {
    headers.get(key)?.to_str().ok()
}

fn bearer(headers: &HeaderMap) -> Option<&str> {
    let (scheme, token) = text_header(headers, "authorization")?.split_once(' ')?;
    scheme.eq_ignore_ascii_case("bearer").then_some(token)
}

fn cookie(headers: &HeaderMap) -> Option<&str> {
    headers
        .get_all(header::COOKIE)
        .iter()
        .filter_map(|value| value.to_str().ok())
        .flat_map(|value| value.split(';'))
        .filter_map(|value| value.trim().split_once('='))
        .find_map(|(key, value)| (key == SESSION_COOKIE && value.len() == 64).then_some(value))
}

fn owner_matches(app: &App, value: &str) -> bool {
    bool::from(app.owner.ct_eq(&hash(value)))
}

fn authorize(app: &App, headers: &HeaderMap) -> Result<(), Failure> {
    if let Some(token) = bearer(headers) {
        return owner_matches(app, token)
            .then_some(())
            .ok_or_else(Failure::unauthorized);
    }
    if let Some(token) = cookie(headers)
        && app.store.session_exists(&hash(token), &app.owner)?
    {
        return Ok(());
    }
    Err(Failure::unauthorized())
}

fn session_cookie(token: &str, lifetime: i64) -> HeaderValue {
    let cookie = format!(
        "{SESSION_COOKIE}={token}; HttpOnly; Secure; SameSite=Strict; Path=/api/v1; Max-Age={lifetime}"
    );
    HeaderValue::from_str(&cookie).expect("Session cookie uses generated hex")
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct SignIn {
    token: String,
}

async fn sign_in(
    State(app): State<Arc<App>>,
    body: Result<Json<SignIn>, JsonRejection>,
) -> Result<impl IntoResponse, Failure> {
    let Json(body) = body.map_err(Failure::invalid_json)?;
    if !owner_matches(&app, &body.token) {
        return Err(Failure::unauthorized());
    }
    let token = format!("{}{}", Uuid::new_v4().simple(), Uuid::new_v4().simple());
    app.store
        .create_session(&hash(&token), &app.owner, SESSION_SECONDS)?;
    Ok((
        StatusCode::NO_CONTENT,
        [(header::SET_COOKIE, session_cookie(&token, SESSION_SECONDS))],
    ))
}

async fn sign_out(
    State(app): State<Arc<App>>,
    headers: HeaderMap,
) -> Result<impl IntoResponse, Failure> {
    if let Some(token) = cookie(&headers) {
        app.store.revoke_session(&hash(token))?;
    }
    Ok((
        StatusCode::NO_CONTENT,
        [(header::SET_COOKIE, session_cookie("", 0))],
    ))
}

#[derive(Deserialize)]
struct Pagination {
    after: Option<Uuid>,
}

async fn projects(
    State(app): State<Arc<App>>,
    headers: HeaderMap,
    Query(query): Query<Pagination>,
) -> Result<impl IntoResponse, Failure> {
    authorize(&app, &headers)?;
    let mut page = json!(app.store.list(query.after)?);
    if let Ok(binding) = std::fs::read_to_string("/etc/hanoryx-hosting")
        && let Some(rows) = page["projects"].as_array_mut()
    {
        for row in rows {
            if row["id"] == binding.trim() {
                row["bridge"] = json!(true);
            }
        }
    }
    Ok(Json(page))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct CreateProject {
    name: String,
}

async fn create(
    State(app): State<Arc<App>>,
    axum::Extension(request_id): axum::Extension<Uuid>,
    headers: HeaderMap,
    body: Result<Json<CreateProject>, JsonRejection>,
) -> Result<impl IntoResponse, Failure> {
    authorize(&app, &headers)?;
    let Json(body) = body.map_err(Failure::invalid_json)?;
    let name = body.name.trim();
    if name.is_empty() || name.chars().count() > 80 || name.chars().any(char::is_control) {
        return Err(Failure(
            StatusCode::BAD_REQUEST,
            "invalid_name",
            "Enter a name of 1–80 characters.",
        ));
    }
    let key = text_header(&headers, "idempotency-key")
        .and_then(|value| Uuid::parse_str(value).ok())
        .ok_or(Failure(
            StatusCode::BAD_REQUEST,
            "invalid_idempotency_key",
            "Supply a UUID idempotency key.",
        ))?;
    let (created, fresh) = app.store.create(name, key, request_id)?;
    Ok((
        if fresh {
            StatusCode::CREATED
        } else {
            StatusCode::OK
        },
        Json(created),
    ))
}

// Asking the runtime for an outcome is safe even after a connection loss.
// A missing receipt is ambiguous, so never repeat the mutation automatically.
async fn reconcile(app: &App, id: Uuid) -> Result<Option<serde_json::Value>, Failure> {
    let Some(row) = app.store.job(id)? else {
        return Ok(None);
    };
    if row["status"] == "unknown"
        && let Some(token) = &app.runtime
    {
        let project = row["project_id"].as_str().ok_or_else(Failure::not_found)?;
        let client = reqwest::Client::builder()
            .no_proxy()
            .redirect(reqwest::redirect::Policy::none())
            .timeout(std::time::Duration::from_secs(3))
            .build()
            .unwrap();
        if let Ok(r) = client
            .get(format!("http://127.0.0.1:7482/{project}/receipt/{id}"))
            .bearer_auth(token)
            .send()
            .await
        {
            let status = match r.status() {
                StatusCode::OK => "completed",
                StatusCode::CONFLICT => "failed",
                _ => return Ok(Some(row)),
            };
            app.store.finish(id, status)?;
            return Ok(app.store.job(id)?);
        }
    }
    Ok(Some(row))
}
async fn operation(
    State(app): State<Arc<App>>,
    headers: HeaderMap,
    Path(id): Path<Uuid>,
) -> Result<impl IntoResponse, Failure> {
    authorize(&app, &headers)?;
    if let Some(job) = reconcile(&app, id).await? {
        return Ok(Json(job));
    }
    Ok(Json(json!(
        app.store.operation(id)?.ok_or_else(Failure::not_found)?
    )))
}

struct Failure(StatusCode, &'static str, &'static str);

impl Failure {
    fn unauthorized() -> Self {
        Self(
            StatusCode::UNAUTHORIZED,
            "unauthorized",
            "Sign in with the owner token.",
        )
    }
    fn not_found() -> Self {
        Self(StatusCode::NOT_FOUND, "not_found", "Resource not found.")
    }
    fn invalid_json(error: JsonRejection) -> Self {
        Self(error.status(), "invalid_body", "Send a valid JSON request.")
    }
}

impl IntoResponse for Failure {
    fn into_response(self) -> Response {
        (
            self.0,
            Json(json!({ "error": { "code": self.1, "message": self.2 } })),
        )
            .into_response()
    }
}

impl From<StoreError> for Failure {
    fn from(error: StoreError) -> Self {
        match error {
            StoreError::Conflict => Self(
                StatusCode::CONFLICT,
                "idempotency_conflict",
                "This request key was used with a different request.",
            ),
            StoreError::SessionLimit => Self(
                StatusCode::TOO_MANY_REQUESTS,
                "session_limit",
                "Sign out of another session or wait for it to expire.",
            ),
            StoreError::Database(error) => {
                eprintln!("Control database error: {error}");
                Self(
                    StatusCode::SERVICE_UNAVAILABLE,
                    "store_unavailable",
                    "Control database unavailable. Retry shortly.",
                )
            }
            StoreError::Lock => Self(
                StatusCode::SERVICE_UNAVAILABLE,
                "store_unavailable",
                "Control database unavailable. Retry shortly.",
            ),
        }
    }
}

async fn chunk(
    State(app): State<Arc<App>>,
    headers: HeaderMap,
    Path((project, id, upload, file, offset)): Path<(Uuid, Uuid, Uuid, usize, u64)>,
    body: axum::body::Bytes,
) -> Result<Response, Failure> {
    authorize(&app, &headers)?;
    if !app.store.exists(project)? {
        return Err(Failure::not_found());
    }
    let unavailable = || {
        Failure(
            StatusCode::SERVICE_UNAVAILABLE,
            "unavailable",
            "Check the runtime and resume your upload.",
        )
    };
    let token = app.runtime.as_ref().ok_or_else(unavailable)?;
    let client = reqwest::Client::builder()
        .no_proxy()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(std::time::Duration::from_secs(30))
        .build()
        .map_err(|_| unavailable())?;
    let response = client
        .put(format!(
            "http://127.0.0.1:7482/{project}/uploads/{id}/{upload}/{file}/{offset}"
        ))
        .bearer_auth(token)
        .body(body)
        .send()
        .await
        .map_err(|_| unavailable())?;
    let status = response.status();
    let data = response
        .json::<serde_json::Value>()
        .await
        .map_err(|_| unavailable())?;
    Ok((status, Json(data)).into_response())
}

async fn backend(
    State(app): State<Arc<App>>,
    axum::Extension(request): axum::Extension<Uuid>,
    headers: HeaderMap,
    Path(id): Path<Uuid>,
    body: Result<Json<crate::runtime::Action>, JsonRejection>,
) -> Result<Response, Failure> {
    use crate::runtime::Action;
    authorize(&app, &headers)?;
    if !app.store.exists(id)? {
        return Err(Failure::not_found());
    }
    let Json(action) = body.map_err(Failure::invalid_json)?;
    if matches!(action, Action::Activity) {
        return Ok(Json(json!({"data":app.store.history(id)?})).into_response());
    }
    let Some(token) = app.runtime.clone() else {
        if matches!(action, Action::Status) {
            return Ok(Json(json!({"data":{"services":{},"offline":true}})).into_response());
        }
        return Err(Failure(
            StatusCode::SERVICE_UNAVAILABLE,
            "disabled",
            "Install the runtime first.",
        ));
    };
    let value = json!(action);
    let operation = match &action {
        Action::Workload { request, .. } => request.as_ref(),
        other => other,
    };
    let job = if matches!(
        operation,
        Action::ContainerFields
            | Action::Inventory
            | Action::Resources
            | Action::Releases
            | Action::Uploads
            | Action::Usage
            | Action::RuntimeLogs
            | Action::Hosting
            | Action::InspectRepo { .. }
            | Action::Web
            | Action::Status
            | Action::Users
            | Action::Tables
            | Action::Policies
            | Action::Buckets
    ) {
        None
    } else {
        let key = text_header(&headers, "idempotency-key")
            .and_then(|v| v.parse().ok())
            .ok_or(Failure(
                StatusCode::BAD_REQUEST,
                "invalid_key",
                "Supply a UUID idempotency key.",
            ))?;
        use hmac::{Hmac, Mac};
        let mut mac = Hmac::<Sha256>::new_from_slice(&app.owner).unwrap();
        mac.update(value.to_string().as_bytes());
        let workload = value["workload"].as_str();
        let value = if value["action"] == "workload" {
            &value["request"]
        } else {
            &value
        };
        let kind = format!(
            "{} {}",
            value["action"].as_str().unwrap(),
            value["service"]
                .as_str()
                .or_else(|| value["command"]
                    .as_str()
                    .filter(|s| matches!(*s, "start" | "stop" | "restart")))
                .unwrap_or("")
        )
        .trim()
        .to_owned();
        let kind = workload.map(|id| format!("{kind} · {id}")).unwrap_or(kind);
        let (job, fresh) =
            app.store
                .begin_job(id, request, key, &mac.finalize().into_bytes(), &kind)?;
        if !fresh {
            let op = reconcile(&app, job).await?.ok_or_else(Failure::not_found)?;
            let code = match op["status"].as_str() {
                Some("completed") => StatusCode::OK,
                Some("running") => StatusCode::ACCEPTED,
                _ => StatusCode::CONFLICT,
            };
            return Ok((code, Json(json!({"operation":op,"replayed":true}))).into_response());
        }
        Some(job)
    };
    let task = tokio::spawn(async move {
        let client = reqwest::Client::builder()
            .no_proxy()
            .redirect(reqwest::redirect::Policy::none())
            .timeout(std::time::Duration::from_secs(140))
            .build()
            .unwrap();
        let mut request = client
            .post(format!("http://127.0.0.1:7482/{id}"))
            .bearer_auth(token);
        if let Some(job) = job {
            request = request.header("x-operation-id", job.to_string());
        }
        let reply = request.json(&value).send().await;
        let (status, data) = match reply {
            Ok(r) => {
                let status = r.status();
                match r.json::<serde_json::Value>().await {
                    Ok(value) => (status, value),
                    Err(_) => (
                        StatusCode::SERVICE_UNAVAILABLE,
                        json!({"error":{"message":"Invalid runtime response. Check activity before retrying."}}),
                    ),
                }
            }
            Err(_) => (
                StatusCode::SERVICE_UNAVAILABLE,
                json!({"error":{"message":"Runtime unavailable. Check project status before retrying."}}),
            ),
        };
        let failed = !status.is_success() || data.get("query_error").is_some();
        let op = if let Some(job) = job {
            app.store.finish(
                job,
                if status == StatusCode::SERVICE_UNAVAILABLE {
                    "unknown"
                } else if failed {
                    "failed"
                } else {
                    "completed"
                },
            )?;
            app.store.job(job)?
        } else {
            None
        };
        if failed {
            let message = data["query_error"]
                .as_str()
                .or(data["error"]["message"].as_str())
                .unwrap_or("Runtime request failed.");
            return Ok((
                if status.is_success() {
                    StatusCode::BAD_REQUEST
                } else {
                    status
                },
                Json(json!({"error":{"message":message},"operation":op})),
            )
                .into_response());
        }
        Ok(Json(json!({"data":data,"operation":op})).into_response())
    });
    task.await.map_err(|_| {
        Failure(
            StatusCode::INTERNAL_SERVER_ERROR,
            "interrupted",
            "Check the operation status.",
        )
    })?
}
