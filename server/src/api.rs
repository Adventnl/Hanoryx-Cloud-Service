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
}

pub async fn serve(
    port: u16,
    state: PathBuf,
    assets: PathBuf,
    owner: &str,
) -> Result<(), Box<dyn std::error::Error>> {
    let index = assets.join("live.html");
    if !index.is_file() {
        return Err("Dashboard assets are missing".into());
    }
    let app = Arc::new(App {
        store: Store::open(&state)?,
        owner: hash(owner),
    });
    let api = Router::new()
        .route("/session", post(sign_in).delete(sign_out))
        .route("/projects", get(projects).post(create))
        .route("/operations/{id}", get(operation))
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
    Ok(Json(app.store.list(query.after)?))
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

async fn operation(
    State(app): State<Arc<App>>,
    headers: HeaderMap,
    Path(id): Path<Uuid>,
) -> Result<impl IntoResponse, Failure> {
    authorize(&app, &headers)?;
    Ok(Json(
        app.store.operation(id)?.ok_or_else(Failure::not_found)?,
    ))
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
                "This request key was used with a different name.",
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
