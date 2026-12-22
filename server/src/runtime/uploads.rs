use super::*;
use sha2::Digest;
use std::io::{Seek, SeekFrom, Write};

#[derive(Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct Asset {
    pub path: String,
    size: u64,
    sha256: String,
}

#[derive(Serialize, Deserialize)]
struct Transfer {
    id: Uuid,
    created: u64,
    expected: Option<Uuid>,
    files: Vec<Asset>,
}
fn dir(id: Uuid, rev: Uuid) -> String {
    format!("web/{id}/uploads/{rev}")
}
fn load(id: Uuid, rev: Uuid) -> Result<Transfer> {
    let data = fs::read(format!("{}/manifest.json", dir(id, rev))).map_err(|_| "Unknown upload")?;
    serde_json::from_slice(&data).map_err(|_| "Damaged manifest")
}
fn offset(id: Uuid, rev: Uuid, n: usize) -> u64 {
    fs::metadata(format!("{}/{n}", dir(id, rev)))
        .map(|m| m.len())
        .unwrap_or(0)
}
fn sealed(id: Uuid, rev: Uuid) -> bool {
    std::path::Path::new(&format!("{}/verified", dir(id, rev))).is_file()
}
fn pending(id: Uuid, rev: Uuid) -> Result<Transfer> {
    let session = load(id, rev)?;
    if sealed(id, rev) || session.created + 86400 <= now() {
        return Err("Upload expired or finalized");
    }
    Ok(session)
}
fn describe(id: Uuid, t: &Transfer) -> Value {
    let mut v = json!(t);
    v["offsets"] = json!(
        (0..t.files.len())
            .map(|n| offset(id, t.id, n))
            .collect::<Vec<_>>()
    );
    v["verified"] = json!(sealed(id, t.id));
    v
}
fn inventory(id: Uuid) -> Result<Vec<Transfer>> {
    let base = format!("web/{id}/uploads");
    fs::create_dir_all(&base).map_err(|_| "Upload directory unavailable")?;
    let mut rows = vec![];
    for entry in fs::read_dir(base)
        .map_err(|_| "Uploads unavailable")?
        .flatten()
    {
        let Ok(key) = entry.file_name().to_string_lossy().parse() else {
            continue;
        };
        let t = load(id, key)?;
        if !sealed(id, key) && t.created + 86400 <= now() {
            fs::remove_dir_all(entry.path()).map_err(|_| "Expired upload cleanup failed")?;
        } else {
            rows.push(t)
        }
    }
    rows.sort_by_key(|v| std::cmp::Reverse(v.created));
    Ok(rows)
}
pub fn manage(id: Uuid, a: Action, active: Option<Uuid>, previous: Option<Uuid>) -> Result<Value> {
    let rows = inventory(id)?;
    match a {
        Action::Uploads => Ok(Value::Array(rows.iter().map(|t| describe(id, t)).collect())),
        Action::DeleteArtifact { upload } => {
            if Some(upload) == active || Some(upload) == previous || !sealed(id, upload) {
                return Err(
                    "Only verified artifacts outside the active and rollback slots can be deleted",
                );
            }
            fs::remove_dir_all(dir(id, upload)).map_err(|_| "Cannot delete artifact")?;
            Ok(json!({"deleted":upload}))
        }
        Action::CancelUpload { upload } => {
            pending(id, upload)?;
            fs::remove_dir_all(dir(id, upload)).map_err(|_| "Cannot cancel upload")?;
            Ok(json!({"cancelled":upload}))
        }
        Action::Upload { files, expected } => {
            if active != expected {
                return Err("Site changed. Refresh before replacing it.");
            }
            let mut paths = std::collections::HashSet::new();
            if files.is_empty()
                || files.len() > 256
                || !files.iter().any(|f| f.path == "index.html" && f.size > 0)
                || files.iter().any(|f| {
                    web::mime(&f.path).is_none()
                        || !paths.insert(&f.path)
                        || f.size > 32 * 1024 * 1024
                        || f.sha256.len() != 64
                        || !f.sha256.bytes().all(|b| b.is_ascii_hexdigit())
                })
                || files.iter().map(|f| f.size).sum::<u64>() > 128 * 1024 * 1024
            {
                return Err(
                    "Require index.html, distinct safe asset paths, SHA-256, ≤256 files, ≤32 MiB each and ≤128 MiB total",
                );
            }
            if let Some(old) = rows
                .iter()
                .find(|t| t.files == files && t.expected == expected && !sealed(id, t.id))
            {
                return Ok(describe(id, old));
            }
            if rows.iter().filter(|t| !sealed(id, t.id)).count() >= 4 || rows.len() >= 64 {
                return Err("Site quota reached (4 pending, 64 total)");
            }
            let t = Transfer {
                id: Uuid::new_v4(),
                created: now(),
                expected,
                files,
            };
            let base = dir(id, t.id);
            fs::create_dir(&base).map_err(|_| "Cannot stage upload")?;
            atomic(
                &format!("{base}/manifest.json"),
                &serde_json::to_vec(&t).unwrap(),
            )?;
            Ok(describe(id, &t))
        }
        _ => Err("Unsupported upload action"),
    }
}
pub fn append(
    project: Uuid,
    id: Uuid,
    rev: Uuid,
    n: usize,
    start: u64,
    bytes: &[u8],
) -> Result<Value> {
    if id != project {
        resources::owns(project, id, resources::Kind::Site)?;
    }
    let _guard = resource_lock(id)?;
    let t = pending(id, rev)?;
    let file = t.files.get(n).ok_or("Unknown file")?;
    let end = start
        .checked_add(bytes.len() as u64)
        .ok_or("Invalid offset")?;
    let current = offset(id, rev, n);
    if bytes.is_empty() || end > file.size || start > current {
        return Err("Chunk outside declared range");
    }
    let mut f = fs::OpenOptions::new()
        .create(true)
        .truncate(false)
        .read(true)
        .write(true)
        .open(format!("{}/{n}", dir(id, rev)))
        .map_err(|_| "Cannot open asset")?;
    f.seek(SeekFrom::Start(start))
        .map_err(|_| "Invalid position")?;
    if start < current {
        let mut prior = vec![0; bytes.len()];
        if f.read_exact(&mut prior).is_err() || prior != bytes {
            return Err("Offset conflict. Resume from the recorded offset.");
        }
    } else {
        f.write_all(bytes)
            .and_then(|_| f.sync_data())
            .map_err(|_| "Chunk write failed. Check free space.")?;
    }
    Ok(json!({"offset":end.max(current)}))
}
pub fn verify(id: Uuid, rev: Uuid, active: Option<Uuid>) -> Result<()> {
    let t = load(id, rev)?;
    if active != t.expected {
        return Err("Stale upload plan. Refresh and review again.");
    }
    if sealed(id, rev) {
        return Ok(());
    }
    pending(id, rev)?;
    for (n, file) in t.files.iter().enumerate() {
        if offset(id, rev, n) != file.size {
            return Err("Incomplete upload");
        }
        let path = format!("{}/{n}", dir(id, rev));
        if file.size == 0 {
            atomic(&path, &[])?;
        }
        let mut f = fs::File::open(&path).map_err(|_| "Missing asset")?;
        let mut hash = Sha256::new();
        std::io::copy(&mut f, &mut hash).map_err(|_| "Cannot read asset")?;
        if !format!("{:x}", hash.finalize()).eq_ignore_ascii_case(&file.sha256) {
            return Err("Asset checksum mismatch. Cancel and re-upload.");
        }
    }
    atomic(&format!("{}/verified", dir(id, rev)), b"1")
}
pub fn paths(id: Uuid, rev: Uuid) -> Result<Vec<String>> {
    Ok(load(id, rev)?.files.into_iter().map(|f| f.path).collect())
}
pub fn asset(id: Uuid, rev: Uuid, path: &str) -> Result<Vec<u8>> {
    if !sealed(id, rev) {
        return Err("Unverified release");
    }
    let n = load(id, rev)?
        .files
        .iter()
        .position(|f| f.path == path)
        .ok_or("Asset missing")?;
    fs::read(format!("{}/{n}", dir(id, rev))).map_err(|_| "Cannot read asset")
}
