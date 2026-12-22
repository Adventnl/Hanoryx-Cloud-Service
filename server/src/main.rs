mod api;
mod runtime;
mod store;

use clap::{Parser, Subcommand};
use reqwest::blocking::Client;
use serde_json::{Value, json};
use std::{error::Error, fs, net::Ipv4Addr, path::PathBuf, time::Duration};
use uuid::Uuid;

const DEFAULT_PORT: u16 = 7480;

#[derive(Parser)]
#[command(version, about = "Manage Hanoryx Cloud workspaces")]
struct Arguments {
    #[arg(long, global = true, default_value_t = DEFAULT_PORT)]
    port: u16,
    #[arg(long, global = true)]
    token_file: Option<PathBuf>,
    #[arg(long, global = true)]
    json: bool,
    #[command(subcommand)]
    command: Command,
}

#[derive(Subcommand)]
enum Command {
    /// Run the isolated Podman manager and application gateway.
    Runtime,
    /// Send at most 1 MiB of a staged site asset from stdin.
    UploadChunk {
        project: Uuid,
        target: Uuid,
        upload: Uuid,
        file: usize,
        offset: u64,
    },
    /// Read a project action as JSON from stdin.
    Backend {
        id: Uuid,
        #[arg(long)]
        idempotency_key: Option<Uuid>,
    },
    Serve {
        #[arg(long)]
        state: PathBuf,
        #[arg(long)]
        assets: PathBuf,
    },
    Projects {
        #[arg(long)]
        after: Option<Uuid>,
    },
    Create {
        name: String,
        #[arg(long)]
        idempotency_key: Option<Uuid>,
    },
    Operation {
        id: Uuid,
    },
}

fn main() {
    let args = Arguments::parse();
    let machine_readable = args.json;
    if let Err(message) = run(args) {
        if machine_readable {
            eprintln!("{}", json!({ "error": { "message": message.to_string() } }));
        } else {
            eprintln!("{message}");
        }
        std::process::exit(1);
    }
}

fn run(args: Arguments) -> Result<(), Box<dyn Error>> {
    let token_path = args.token_file.ok_or("--token-file is required")?;
    let token = fs::read_to_string(token_path)?;
    let token = token.trim();
    if token.len() != 64 || !token.bytes().all(|byte| byte.is_ascii_hexdigit()) {
        return Err("Owner token must contain 64 hexadecimal characters".into());
    }
    let base = format!("http://{}:{}/api/v1", Ipv4Addr::LOCALHOST, args.port);
    let request = match args.command {
        Command::Runtime => {
            return Ok(tokio::runtime::Builder::new_multi_thread()
                .enable_all()
                .build()?
                .block_on(runtime::serve(token.to_owned()))?);
        }
        Command::Serve { state, assets } => {
            return tokio::runtime::Builder::new_multi_thread()
                .enable_all()
                .build()?
                .block_on(api::serve(args.port, state, assets, token));
        }
        command => {
            let client = Client::builder()
                .no_proxy()
                .redirect(reqwest::redirect::Policy::none())
                .timeout(Duration::from_secs(5))
                .build()?;
            match command {
                Command::Projects { after } => {
                    let url = after.map_or_else(
                        || format!("{base}/projects"),
                        |cursor| format!("{base}/projects?after={cursor}"),
                    );
                    client.get(url)
                }
                Command::Create {
                    name,
                    idempotency_key,
                } => client
                    .post(format!("{base}/projects"))
                    .header(
                        "idempotency-key",
                        idempotency_key.unwrap_or_else(Uuid::new_v4).to_string(),
                    )
                    .json(&json!({ "name": name })),
                Command::Operation { id } => client.get(format!("{base}/operations/{id}")),
                Command::UploadChunk {
                    project,
                    target,
                    upload,
                    file,
                    offset,
                } => {
                    use std::io::Read;
                    let mut bytes = Vec::new();
                    std::io::stdin().take(1048577).read_to_end(&mut bytes)?;
                    if !(1..=1048576).contains(&bytes.len()) {
                        return Err("Supply 1 byte to 1 MiB per chunk".into());
                    }
                    client
                        .put(format!(
                            "{base}/projects/{project}/uploads/{target}/{upload}/{file}/{offset}"
                        ))
                        .timeout(Duration::from_secs(35))
                        .header("content-type", "application/octet-stream")
                        .body(bytes)
                }
                Command::Backend {
                    id,
                    idempotency_key,
                } => {
                    let action: runtime::Action = serde_json::from_reader(std::io::stdin())?;
                    client
                        .post(format!("{base}/projects/{id}/backend"))
                        .timeout(Duration::from_secs(150))
                        .header(
                            "idempotency-key",
                            idempotency_key.unwrap_or_else(Uuid::new_v4).to_string(),
                        )
                        .json(&action)
                }
                Command::Runtime | Command::Serve { .. } => unreachable!(),
            }
        }
    };
    let response = request.bearer_auth(token).send()?;
    let status = response.status();
    let request_id = response
        .headers()
        .get("x-request-id")
        .and_then(|value| value.to_str().ok())
        .unwrap_or("unavailable")
        .to_owned();
    let body: Value = response.json()?;
    if !status.is_success() {
        let message = body["error"]["message"]
            .as_str()
            .unwrap_or("Request failed");
        return Err(format!("{message} (HTTP {}, request {request_id})", status.as_u16()).into());
    }
    if args.json {
        println!("{body}");
    } else {
        println!("{}", serde_json::to_string_pretty(&body)?);
    }
    Ok(())
}
