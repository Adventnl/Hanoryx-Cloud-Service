use super::*;
use axum::{
    body::{Body, Bytes},
    http::{Method, Uri},
    response::{IntoResponse, Response},
};
use tower_http::cors::{Any, CorsLayer};

fn valid(b: &Binding, token: &str) -> bool {
    let Some((input, sig)) = token.rsplit_once('.') else {
        return false;
    };
    let Ok(sig) = B64.decode(sig) else {
        return false;
    };
    let mut mac = Signature::new_from_slice(b.key.as_bytes()).unwrap();
    mac.update(input.as_bytes());
    if mac.verify_slice(&sig).is_err() {
        return false;
    }
    let Some((header, payload)) = input.split_once('.') else {
        return false;
    };
    let decode = |s: &str| {
        B64.decode(s)
            .ok()
            .and_then(|v| serde_json::from_slice::<Value>(&v).ok())
            .unwrap_or_default()
    };
    let claims = decode(payload);
    decode(header)["alg"] == "HS256"
        && claims["iss"] == b.issuer()
        && claims["aud"] == b.db
        && claims["exp"].as_u64().is_some_and(|time| time > now())
        && (token == b.anon
            || (claims["role"] == format!("{}_user", b.db)
                && claims["sub"]
                    .as_str()
                    .is_some_and(|s| Uuid::parse_str(s).is_ok())))
}
pub fn routes() -> Router {
    Router::new()
        .route("/{id}/{kind}/v1/{*path}", axum::routing::any(proxy))
        .layer(DefaultBodyLimit::max(9 * 1024 * 1024))
        .layer(
            CorsLayer::new()
                .allow_origin(Any)
                .allow_headers(Any)
                .allow_methods(Any)
                .expose_headers(Any),
        )
        .with_state(
            reqwest::Client::builder()
                .no_proxy()
                .redirect(reqwest::redirect::Policy::none())
                .timeout(Duration::from_secs(25))
                .build()
                .unwrap(),
        )
}
async fn proxy(
    State(client): State<reqwest::Client>,
    Path((id, kind, path)): Path<(Uuid, String, String)>,
    method: Method,
    uri: Uri,
    headers: HeaderMap,
    body: Bytes,
) -> std::result::Result<Response, StatusCode> {
    use StatusCode as S;
    let b = Binding::load(id).map_err(|_| S::NOT_FOUND)?;
    let port = match kind.as_str() {
        "auth"
            if matches!(
                path.as_str(),
                "token" | "user" | "logout" | "signup" | "settings"
            ) =>
        {
            b.auth
        }
        "rest" => b.rest,
        "storage" => b.storage,
        _ => None,
    }
    .ok_or(S::NOT_FOUND)?;
    let signed = kind == "storage" && path.starts_with("object/sign/") && method == Method::GET;
    if !signed
        && headers
            .get("apikey")
            .is_none_or(|v| v.as_bytes() != b.anon.as_bytes())
    {
        return Err(S::UNAUTHORIZED);
    }
    let token = match headers.get("authorization") {
        Some(h) => h
            .to_str()
            .ok()
            .and_then(|v| v.strip_prefix("Bearer "))
            .ok_or(S::UNAUTHORIZED)?,
        None => &b.anon,
    };
    if !valid(&b, token) {
        return Ok((
            S::UNAUTHORIZED,
            Json(json!({"message":"Invalid or expired token"})),
        )
            .into_response());
    }
    let (_, tail) = uri
        .path_and_query()
        .unwrap()
        .as_str()
        .split_once("/v1/")
        .ok_or(S::BAD_REQUEST)?;
    let mut req = client
        .request(method, format!("http://127.0.0.1:{port}/{tail}"))
        .body(body);
    if !signed {
        req = req.bearer_auth(token);
    }
    for name in [
        "content-type",
        "prefer",
        "range",
        "range-unit",
        "accept",
        "accept-profile",
        "content-profile",
        "x-upsert",
        "cache-control",
        "x-supabase-api-version",
        "if-match",
        "if-none-match",
    ] {
        if let Some(v) = headers.get(name) {
            req = req.header(name, v);
        }
    }
    let mut res = req.send().await.map_err(|_| S::BAD_GATEWAY)?;
    let mut out = Response::builder()
        .status(res.status())
        .header("x-content-type-options", "nosniff")
        .header("content-security-policy", "default-src 'none'; sandbox")
        .header("cache-control", "no-store");
    for name in [
        "content-type",
        "content-range",
        "content-disposition",
        "etag",
        "preference-applied",
        "retry-after",
    ] {
        if let Some(v) = res.headers().get(name) {
            out = out.header(name, v);
        }
    }
    let mut data = Vec::new();
    while let Some(chunk) = res.chunk().await.map_err(|_| S::BAD_GATEWAY)? {
        if data.len() + chunk.len() > 10 * 1024 * 1024 {
            return Err(S::PAYLOAD_TOO_LARGE);
        }
        data.extend_from_slice(&chunk);
    }
    out.body(Body::from(data)).map_err(|_| S::BAD_GATEWAY)
}
