use rusqlite::{Connection, OptionalExtension, TransactionBehavior, params};
use serde::Serialize;
use std::path::Path;
use std::sync::Mutex;
use uuid::Uuid;

const PAGE_SIZE: usize = 100;

const SCHEMA: &str = "
CREATE TABLE projects (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    created_at INTEGER NOT NULL DEFAULT (unixepoch())
) STRICT;
CREATE TABLE operations (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id),
    idempotency_key TEXT NOT NULL UNIQUE,
    request_id TEXT NOT NULL,
    created_at INTEGER NOT NULL DEFAULT (unixepoch())
) STRICT;
CREATE TABLE sessions (
    digest BLOB PRIMARY KEY,
    owner BLOB NOT NULL,
    expires_at INTEGER NOT NULL
) STRICT;
PRAGMA user_version = 1;
";

#[derive(Debug)]
pub enum StoreError {
    Conflict,
    SessionLimit,
    Database(rusqlite::Error),
    Lock,
}

impl From<rusqlite::Error> for StoreError {
    fn from(error: rusqlite::Error) -> Self {
        Self::Database(error)
    }
}

#[derive(Serialize)]
pub struct Project {
    id: String,
    name: String,
    created_at: i64,
}

impl Project {
    fn read(row: &rusqlite::Row<'_>) -> rusqlite::Result<Self> {
        Ok(Self {
            id: row.get(0)?,
            name: row.get(1)?,
            created_at: row.get(2)?,
        })
    }
}

#[derive(Serialize)]
pub struct Page {
    projects: Vec<Project>,
    next: Option<String>,
}

#[derive(Serialize)]
pub struct Operation {
    pub id: String,
    pub project_id: String,
    request_id: String,
    created_at: i64,
    kind: &'static str,
    status: &'static str,
}

impl Operation {
    fn read(row: &rusqlite::Row<'_>) -> rusqlite::Result<Self> {
        Ok(Self {
            id: row.get(0)?,
            project_id: row.get(1)?,
            request_id: row.get(2)?,
            created_at: row.get(3)?,
            kind: "create_project",
            status: "completed",
        })
    }
}

#[derive(Serialize)]
pub struct Created {
    project: Project,
    operation: Operation,
}

pub struct Store(Mutex<Connection>);

impl Store {
    pub fn open(path: &Path) -> Result<Self, Box<dyn std::error::Error>> {
        let mut db = Connection::open(path)?;
        db.pragma_update(None, "foreign_keys", true)?;
        db.pragma_update(None, "journal_mode", "WAL")?;
        let transaction = db.transaction_with_behavior(TransactionBehavior::Immediate)?;
        let version: u32 =
            transaction.pragma_query_value(None, "user_version", |row| row.get(0))?;
        match version {
            0 => transaction.execute_batch(SCHEMA)?,
            1 => {}
            _ => return Err(format!("Unsupported database version {version}").into()),
        }
        transaction.execute_batch("CREATE TABLE IF NOT EXISTS backend_jobs(
            id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id), request_id TEXT NOT NULL,
            key TEXT UNIQUE NOT NULL, digest BLOB NOT NULL, kind TEXT NOT NULL, status TEXT NOT NULL,
            created_at INTEGER NOT NULL DEFAULT(unixepoch()), updated_at INTEGER NOT NULL DEFAULT(unixepoch())
        ) STRICT;
        UPDATE backend_jobs SET status='unknown', updated_at=unixepoch() WHERE status='running';")?;
        transaction.commit()?;
        Ok(Self(Mutex::new(db)))
    }

    pub fn list(&self, after: Option<Uuid>) -> Result<Page, StoreError> {
        let db = self.0.lock().map_err(|_| StoreError::Lock)?;
        let cursor = after.map(|id| id.to_string()).unwrap_or_default();
        let mut statement = db.prepare(
            "SELECT id, name, created_at FROM projects WHERE id > ? ORDER BY id LIMIT ?",
        )?;
        let mut projects = statement
            .query_map(params![cursor, (PAGE_SIZE + 1) as i64], Project::read)?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        let next = (projects.len() > PAGE_SIZE).then(|| projects[PAGE_SIZE - 1].id.clone());
        projects.truncate(PAGE_SIZE);
        Ok(Page { projects, next })
    }

    pub fn create(
        &self,
        name: &str,
        key: Uuid,
        request_id: Uuid,
    ) -> Result<(Created, bool), StoreError> {
        let mut db = self.0.lock().map_err(|_| StoreError::Lock)?;
        let tx = db.transaction_with_behavior(TransactionBehavior::Immediate)?;
        let key = key.to_string();
        if let Some(operation) = tx.query_row(
            "SELECT id, project_id, request_id, created_at FROM operations WHERE idempotency_key = ?",
            [&key], Operation::read,
        ).optional()? {
            let project = tx.query_row(
                "SELECT id, name, created_at FROM projects WHERE id = ?",
                [&operation.project_id], Project::read,
            )?;
            if project.name != name {
                return Err(StoreError::Conflict);
            }
            return Ok((Created { project, operation }, false));
        }
        let project = tx.query_row(
            "INSERT INTO projects (id, name) VALUES (?, ?) RETURNING id, name, created_at",
            params![Uuid::new_v4().to_string(), name],
            Project::read,
        )?;
        let operation = tx.query_row(
            "INSERT INTO operations (id, project_id, idempotency_key, request_id)
             VALUES (?, ?, ?, ?) RETURNING id, project_id, request_id, created_at",
            params![
                Uuid::new_v4().to_string(),
                project.id,
                key,
                request_id.to_string()
            ],
            Operation::read,
        )?;
        tx.commit()?;
        Ok((Created { project, operation }, true))
    }

    pub fn operation(&self, id: Uuid) -> Result<Option<Operation>, StoreError> {
        let db = self.0.lock().map_err(|_| StoreError::Lock)?;
        Ok(db
            .query_row(
                "SELECT id, project_id, request_id, created_at FROM operations WHERE id = ?",
                [id.to_string()],
                Operation::read,
            )
            .optional()?)
    }

    pub fn create_session(
        &self,
        digest: &[u8],
        owner: &[u8],
        duration: i64,
    ) -> Result<(), StoreError> {
        let mut db = self.0.lock().map_err(|_| StoreError::Lock)?;
        let tx = db.transaction_with_behavior(TransactionBehavior::Immediate)?;
        tx.execute(
            "DELETE FROM sessions WHERE expires_at <= unixepoch() OR owner != ?",
            [owner],
        )?;
        let count: i64 = tx.query_row("SELECT count(*) FROM sessions", [], |row| row.get(0))?;
        if count >= 32 {
            return Err(StoreError::SessionLimit);
        }
        tx.execute(
            "INSERT INTO sessions VALUES (?, ?, unixepoch() + ?)",
            params![digest, owner, duration],
        )?;
        tx.commit()?;
        Ok(())
    }

    pub fn session_exists(&self, digest: &[u8], owner: &[u8]) -> Result<bool, StoreError> {
        let db = self.0.lock().map_err(|_| StoreError::Lock)?;
        Ok(db.query_row(
            "SELECT EXISTS(SELECT 1 FROM sessions WHERE digest = ? AND owner = ? AND expires_at > unixepoch())",
            params![digest, owner], |row| row.get(0),
        )?)
    }

    pub fn revoke_session(&self, digest: &[u8]) -> Result<(), StoreError> {
        let db = self.0.lock().map_err(|_| StoreError::Lock)?;
        db.execute("DELETE FROM sessions WHERE digest = ?", [digest])?;
        Ok(())
    }
}

impl Store {
    pub fn exists(&self, id: Uuid) -> Result<bool, StoreError> {
        let db = self.0.lock().map_err(|_| StoreError::Lock)?;
        Ok(db.query_row(
            "SELECT EXISTS(SELECT 1 FROM projects WHERE id=?)",
            [id.to_string()],
            |r| r.get(0),
        )?)
    }
    pub fn begin_job(
        &self,
        project: Uuid,
        request: Uuid,
        key: Uuid,
        digest: &[u8],
        kind: &str,
    ) -> Result<(Uuid, bool), StoreError> {
        let db = self.0.lock().map_err(|_| StoreError::Lock)?;
        let project = project.to_string();
        let key = key.to_string();
        if let Some((id, target, previous)) = db
            .query_row(
                "SELECT id,project_id,digest FROM backend_jobs WHERE key=?",
                [&key],
                |r| {
                    Ok((
                        r.get::<_, String>(0)?,
                        r.get::<_, String>(1)?,
                        r.get::<_, Vec<u8>>(2)?,
                    ))
                },
            )
            .optional()?
        {
            if target != project || previous != digest {
                return Err(StoreError::Conflict);
            }
            return Ok((id.parse().map_err(|_| StoreError::Lock)?, false));
        }
        let id = Uuid::new_v4();
        db.execute("INSERT INTO backend_jobs(id,project_id,request_id,key,digest,kind,status) VALUES (?,?,?,?,?,?,'running')",params![id.to_string(),project,request.to_string(),key,digest,kind])?;
        Ok((id, true))
    }
    pub fn finish(&self, id: Uuid, status: &str) -> Result<(), StoreError> {
        let db = self.0.lock().map_err(|_| StoreError::Lock)?;
        db.execute(
            "UPDATE backend_jobs SET status=?,updated_at=unixepoch() WHERE id=?",
            params![status, id.to_string()],
        )?;
        Ok(())
    }
    pub fn job(&self, id: Uuid) -> Result<Option<serde_json::Value>, StoreError> {
        let db = self.0.lock().map_err(|_| StoreError::Lock)?;
        Ok(db.query_row("SELECT project_id, request_id, kind, status, created_at,updated_at FROM backend_jobs WHERE id=?",[id.to_string()],|r|Ok(serde_json::json!({"id":id,"project_id":r.get::<_,String>(0)?,"request_id":r.get::<_,String>(1)?,"kind":r.get::<_,String>(2)?,"status":r.get::<_,String>(3)?,"created_at":r.get::<_,i64>(4)?,"updated_at":r.get::<_,i64>(5)?}))).optional()?)
    }
}

impl Store {
    pub fn history(&self, id: Uuid) -> Result<serde_json::Value, StoreError> {
        let db = self.0.lock().map_err(|_| StoreError::Lock)?;
        let mut stmt=db.prepare("SELECT kind,status,datetime(updated_at,'unixepoch'),id FROM backend_jobs WHERE project_id=? ORDER BY updated_at DESC,rowid DESC LIMIT 50")?;
        let values = stmt
            .query_map([id.to_string()], |r| {
                Ok(serde_json::json!({
                    "action":r.get::<_,String>(0)?,
                    "status":r.get::<_,String>(1)?,
                    "updated_utc":r.get::<_,String>(2)?,
                    "operation":r.get::<_,String>(3)?
                }))
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(serde_json::Value::Array(values))
    }
}
