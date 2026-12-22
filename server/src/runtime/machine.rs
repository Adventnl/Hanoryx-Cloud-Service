// The control service already authenticates to this local runtime. Enrollment
// records which installation it saw without exposing the OS machine ID.
use super::*;
use sha2::Digest;
use std::process::Command;

const RECORD: &str = "host-registration";
static ENROLL: Mutex<Option<(Uuid, String, u64)>> = Mutex::new(None);

#[derive(Serialize, Deserialize)]
struct Host {
    id: Uuid,
    fingerprint: String,
    enrolled: u64,
    cordoned: bool,
}
fn load() -> Result<Option<Host>> {
    match fs::read(RECORD) {
        Ok(bytes) => serde_json::from_slice(&bytes)
            .map(Some)
            .map_err(|_| "Invalid host registration"),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(_) => Err("Host registration unavailable"),
    }
}
fn identity() -> Result<String> {
    let machine =
        fs::read_to_string("/etc/machine-id").map_err(|_| "Ubuntu machine identity unavailable")?;
    let machine = machine.trim();
    if machine.len() != 32 || !machine.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err("Invalid host machine identity");
    }
    Ok(format!(
        "{:x}",
        Sha256::digest(format!("hanoryx-host-v1/{machine}"))
    ))
}
fn check(host: &Host) -> Result<()> {
    if host.fingerprint != identity()? {
        return Err(
            "Host identity changed. Verify the runtime installation before placing workloads.",
        );
    }
    Ok(())
}
pub fn placement() -> Result<()> {
    if let Some(host) = load()? {
        check(&host)?;
        if host.cordoned {
            return Err("Server is cordoned. Resume placement from Server.");
        }
    }
    Ok(())
}
fn observe(args: &[&str]) -> Option<String> {
    let mut cmd = Command::new("timeout");
    cmd.arg("5").args(args);
    host::run(cmd, "").ok().filter(|s| !s.is_empty())
}
fn os() -> Option<String> {
    fs::read_to_string("/etc/os-release")
        .ok()?
        .lines()
        .find_map(|l| {
            l.strip_prefix("PRETTY_NAME=")
                .map(|v| v.trim_matches('"').to_string())
        })
}
pub fn handle(action: Action) -> Result<Value> {
    let mut registration = load()?;
    let podman = observe(&["podman", "version", "--format", "{{.Client.Version}}"]);
    let mut ticket = None;
    if !matches!(action, Action::Inventory) {
        let mut slot = ENROLL.lock().map_err(|_| "Restart runtime")?;
        registration = load()?;
        match action {
            Action::BeginEnrollment if registration.is_none() => {
                let fingerprint = identity()?;
                if podman.is_none() {
                    return Err("Install rootless Podman before enrollment");
                }
                let nonce = Uuid::new_v4();
                let expires = now() + 300;
                *slot = Some((nonce, fingerprint, expires));
                ticket = Some(json!({"nonce":nonce,"expires":expires}));
            }
            Action::Enroll { nonce } if registration.is_none() => {
                let (expected, fingerprint, expires) =
                    slot.as_ref().ok_or("Request a new enrollment")?;
                if nonce != *expected
                    || *expires <= now()
                    || identity()? != *fingerprint
                    || podman.is_none()
                {
                    return Err("Enrollment expired or host changed. Review the host again.");
                }
                registration = Some(Host {
                    id: Uuid::new_v4(),
                    fingerprint: fingerprint.clone(),
                    enrolled: now(),
                    cordoned: false,
                });
                *slot = None;
            }
            Action::Cordon { host, enabled } => {
                let current = registration.as_mut().ok_or("Enroll this runtime first")?;
                check(current)?;
                if current.id != host {
                    return Err("Host changed. Refresh inventory.");
                }
                current.cordoned = enabled;
            }
            _ => return Err("Host already registered"),
        }
        if let Some(host) = &registration {
            atomic(RECORD, &serde_json::to_vec(host).unwrap())?;
        }
    }
    let valid = registration.as_ref().is_none_or(|h| check(h).is_ok());
    Ok(json!({
        "registration":registration,"ticket":ticket,"matches":valid,
        "hostname":observe(&["uname","-n"]),"os":os(),"kernel":observe(&["uname","-r"]),
        "arch":std::env::consts::ARCH,"cpu":std::thread::available_parallelism().ok().map(|c|c.get()),
        "memory":fs::read_to_string("/proc/meminfo").ok().and_then(|s|s.lines().next().map(String::from)),
        "podman":podman,"interfaces":observe(&["ip","-brief","address"]),
        "disks":observe(&["df","-Pk","/","."]),"observed":now(),
        "identity":identity().is_ok()
    }))
}
