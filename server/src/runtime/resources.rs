use super::*;
use std::collections::BTreeMap;

#[derive(Deserialize, Serialize)]
struct Environment {
    id: Uuid,
    name: String,
    created: u64,
}
#[derive(Deserialize, Serialize, PartialEq, Copy, Clone)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Container,
    Site,
}

#[derive(Deserialize, Serialize)]
struct Resource {
    id: Uuid,
    name: String,
    environment: Uuid,
    kind: Kind,
    created: u64,
}
#[derive(Deserialize, Serialize)]
struct Catalog {
    version: u8,
    project: Uuid,
    environments: Vec<Environment>,
    workloads: Vec<Resource>,
}

static CATALOG: Mutex<()> = Mutex::new(());
fn load(id: Uuid) -> Result<Catalog> {
    let path = format!("resources/{id}.json");
    match fs::read(&path) {
        Ok(bytes) => {
            let result: Catalog =
                serde_json::from_slice(&bytes).map_err(|_| "Invalid resource catalog")?;
            if result.project != id || result.version != 1 {
                return Err("Unsupported resource catalog");
            }
            Ok(result)
        }
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Catalog {
            version: 1,
            project: id,
            environments: vec![Environment {
                id,
                name: "Production".into(),
                created: 0,
            }],
            workloads: vec![],
        }),
        Err(_) => Err("Resource catalog unavailable"),
    }
}

pub fn catalog(id: Uuid, action: Action) -> Result<Value> {
    let _guard = CATALOG.lock().map_err(|_| "Restart runtime")?;
    let mut catalog = load(id)?;
    let name = match &action {
        Action::Resources => return Ok(json!(catalog)),
        Action::CreateEnvironment { name } | Action::CreateWorkload { name, .. } => name.trim(),
        _ => return Err("Unsupported catalog operation"),
    };
    if name.is_empty() || name.len() > 64 || name.chars().any(char::is_control) {
        return Err("Use a name of 1–64 bytes");
    }
    let next = Uuid::new_v4();
    if let Action::CreateWorkload {
        environment, kind, ..
    } = action
    {
        if !catalog.environments.iter().any(|e| e.id == environment) {
            return Err("Unknown environment");
        }
        if catalog.workloads.len() >= 128
            || catalog
                .workloads
                .iter()
                .any(|w| w.environment == environment && name.eq_ignore_ascii_case(&w.name))
        {
            return Err("Choose a unique workload name within this environment (128 per project)");
        }
        catalog.workloads.push(Resource {
            id: next,
            name: name.into(),
            environment,
            kind,
            created: now(),
        });
    } else {
        if catalog.environments.len() >= 32
            || catalog
                .environments
                .iter()
                .any(|e| name.eq_ignore_ascii_case(&e.name))
        {
            return Err("Choose a unique environment name (32 per project)");
        }
        catalog.environments.push(Environment {
            id: next,
            name: name.into(),
            created: now(),
        });
    }
    fs::create_dir_all("resources").map_err(|_| "Cannot create resource catalog")?;
    atomic(
        &format!("resources/{id}.json"),
        &serde_json::to_vec(&catalog).unwrap(),
    )?;
    Ok(json!(catalog))
}

pub fn owns(project: Uuid, target: Uuid, kind: Kind) -> Result<()> {
    if !load(project)?
        .workloads
        .iter()
        .any(|w| w.id == target && w.kind == kind)
    {
        return Err("Workload unavailable in this project or incompatible resource type");
    }
    Ok(())
}
pub fn scoped(project: Uuid, target: Uuid, action: Action) -> Result<Value> {
    use Action::*;
    if let PromoteApp {
        source,
        release,
        expected,
    } = action
    {
        owns(project, target, Kind::Container)?;
        owns(project, source, Kind::Container)?;
        if source == target {
            return Err("Select a different target");
        }
        if !history(source)?.contains(&release) {
            return Err("Choose a deployed release");
        }
        let mut copy = read_plan(source, release)?;
        copy.id = Uuid::new_v4();
        copy.created = now();
        copy.config.expected = expected;
        copy.bindings = versions(target, &copy.config)?;
        copy.promoted_from = Some(release);
        return save(target, copy);
    }
    let kind = match &action {
        Hosting
        | RuntimeLogs
        | ControlApp { .. }
        | CheckUpdate
        | Usage
        | PlanApp { .. }
        | ApplyApp { .. }
        | Releases
        | RevertApp { .. } => Kind::Container,
        Web | SetSecret { .. } => {
            load(project)?
                .workloads
                .into_iter()
                .find(|w| w.id == target)
                .ok_or("Unknown workload")?
                .kind
        }
        Upload { .. }
        | Uploads
        | DeleteArtifact { .. }
        | CancelUpload { .. }
        | Publish { .. }
        | Rollback
        | Unpublish => Kind::Site,
        _ => return Err("Unsupported workload action"),
    };
    owns(project, target, kind)?;
    dispatch(target, action)
}

#[derive(Serialize, Deserialize)]
struct Plan {
    id: Uuid,
    image: String,
    artifact: String,
    port: u16,
    config: AppConfig,
    bindings: BTreeMap<String, u64>,
    #[serde(default)]
    promoted_from: Option<Uuid>,
    created: u64,
}
fn versions(id: Uuid, config: &AppConfig) -> Result<BTreeMap<String, u64>> {
    let secrets = web::versions(id)?;
    config
        .secrets
        .iter()
        .map(|key| {
            let v = secrets.get(key).ok_or("Missing workload secret")?;
            Ok((key.clone(), *v))
        })
        .collect()
}
fn read_plan(id: Uuid, plan: Uuid) -> Result<Plan> {
    let bytes = fs::read(format!("plans/{id}/{plan}.json")).map_err(|_| "Plan unavailable")?;
    serde_json::from_slice(&bytes).map_err(|_| "Invalid plan")
}
fn save(id: Uuid, plan: Plan) -> Result<Value> {
    let expected = &plan.config.expected;
    if !expected.is_empty()
        && (!(32..=64).contains(&expected.len())
            || !expected.bytes().all(|b| b.is_ascii_hexdigit()))
    {
        return Err("Invalid expected container ID");
    }
    fs::create_dir_all(format!("plans/{id}")).map_err(|_| "Cannot save plan")?;
    atomic(
        &format!("plans/{id}/{}.json", plan.id),
        &serde_json::to_vec(&plan).unwrap(),
    )?;
    Ok(json!(plan))
}

fn history(id: Uuid) -> Result<Vec<Uuid>> {
    match fs::read(format!("plans/{id}/history.json")) {
        Ok(bytes) => serde_json::from_slice(&bytes).map_err(|_| "Invalid release history"),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(vec![]),
        _ => Err("History unavailable"),
    }
}

pub fn release(id: Uuid, action: Action) -> Result<Value> {
    let path = format!("plans/{id}/history.json");
    match action {
        Action::PlanApp {
            image,
            port,
            config,
        } => {
            if image.len() > 350 || json!(config).to_string().len() > 4096 {
                return Err("Application configuration too large");
            }
            config.validate()?;
            let bindings = versions(id, &config)?;
            let mut cmd = hosting_command(id);
            cmd.args([
                "resolve",
                &image,
                &port.to_string(),
                &json!(config).to_string(),
            ]);
            let artifact = hosting_output(cmd)?["artifact"]
                .as_str()
                .ok_or("Image not resolved")?
                .to_owned();
            save(
                id,
                Plan {
                    id: Uuid::new_v4(),
                    artifact,
                    image,
                    port,
                    config,
                    bindings,
                    promoted_from: None,
                    created: now(),
                },
            )
        }
        Action::Releases => {
            let plans = history(id)?
                .into_iter()
                .rev()
                .map(|key| read_plan(id, key))
                .collect::<Result<Vec<_>>>()?;
            Ok(json!(plans))
        }
        Action::RevertApp { release, expected } => {
            if !history(id)?.contains(&release) {
                return Err("Select a deployed release");
            }
            let mut plan = read_plan(id, release)?;
            plan.id = Uuid::new_v4();
            plan.created = now();
            plan.config.expected = expected;
            if versions(id, &plan.config)? != plan.bindings {
                return Err("Bindings changed. Review a new deployment.");
            }
            save(id, plan)
        }
        Action::ApplyApp { plan } => {
            let _guard = resource_lock(id)?;
            let spec = read_plan(id, plan)?;
            if now() > spec.created + 900 || versions(id, &spec.config)? != spec.bindings {
                return Err("Plan expired or bindings changed. Review again.");
            }
            let mut cmd = hosting_command(id);
            cmd.args([
                "apply",
                &spec.image,
                &spec.port.to_string(),
                &json!(spec.config).to_string(),
                &spec.artifact,
            ]);
            for (key, version) in &spec.bindings {
                cmd.env(
                    format!("HX_BIND_{key}"),
                    web::versioned_binding(id, key, *version)?,
                );
            }
            let result = hosting_output(cmd)?;
            let _lock = CATALOG.lock().map_err(|_| "Restart runtime")?;
            let mut keys = history(id)?;
            keys.push(plan);
            atomic(&path, &serde_json::to_vec(&keys).unwrap()).map_err(
                |_| "Container applied but release history unavailable. Refresh status.",
            )?;
            Ok(result)
        }
        _ => Err("Unsupported release command"),
    }
}
