# Provider research and integration status

These are selected design inputs checked against upstream references, not a complete property inventory. Hanoryx has no general cloud account discovery or verified hosted adapters in this increment. Each row below has **read unavailable, write unavailable** in the new resource model. A provider connection must establish account ownership, applicable regions, plan, resource scope and independent read and mutation permissions before enabling any action. Never infer those permissions from a successful token check alone.

## Cloudflare

| Upstream setting | Contract and dependencies | Read, change, impact and verification |
| --- | --- | --- |
| [Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/) production branch, build root and deploy command | Strings. Branch defaults to main and the production deploy command defaults to npx wrangler deploy. Requires an installed repository connection. | Inspect build settings and revision, update trigger configuration, then test a matching and excluded push. A successful build alone does not prove the active version. |
| [Pages direct upload](https://developers.cloudflare.com/pages/get-started/direct-upload/) and [deployments API](https://developers.cloudflare.com/api/resources/pages/subresources/projects/subresources/deployments/methods/create/) | Prebuilt file set. Check current project integration mode, upload method and file limits before transfer. | List deployments, stage assets and create a deployment. Compare preview bytes and production alias separately. |
| [Compatibility](https://developers.cloudflare.com/workers/configuration/compatibility-dates/) and [bindings](https://developers.cloudflare.com/workers/runtime-apis/bindings/) | compatibility_date is a date string. Pin explicitly. Bindings map names to typed resources with access scoped to the target. | Read version metadata. Upload new version and test changed behavior before moving production traffic. |
| [Deployments API](https://developers.cloudflare.com/api/resources/workers/subresources/scripts/subresources/deployments/methods/create/) and [gradual deployment](https://developers.cloudflare.com/workers/versions-and-deployments/gradual-deployments/) | Percentage strategy with version_id strings and numeric percentages totaling 100. Require uploaded versions and runtime support. | List deployments, POST a new split, read back the active versions and measure served traffic. A rollback changes code routing only. |
| [Containers](https://developers.cloudflare.com/containers/configuration/wrangler/) | Image, instance sizing and placement belong to container configuration. Check class, account limits and supported rollout modes independently of Worker routes. | Observe instances and versions before and after rollout. Require an application probe. |
| [DNS records](https://developers.cloudflare.com/api/resources/dns/subresources/records/methods/create/) and [Spectrum](https://developers.cloudflare.com/spectrum/reference/configuration-options/) | Typed name, record type and content with record-specific priority, proxy and TTL constraints. Spectrum protocol and port controls depend on entitlement. | Read zone records and Spectrum apps separately. Write only to a selected zone or application. Verify authoritative answers and protocol reachability independently. No public port implied by a DNS change. |
| [Queues](https://developers.cloudflare.com/queues/configuration/batching-retries/) consumer max_batch_size | Integer, default 10 messages, range 1–100. Batch timeout is an independent trigger. | Read and update consumer settings. Measure actual batch sizes, retries and queue lag after the update. |
| [R2 uploads](https://developers.cloudflare.com/r2/objects/upload-objects/) | Binary object data. Single upload up to 5 GiB. Multipart up to 5 TiB and 10,000 parts. | List parts, complete or abort a session and compare object metadata and retrieved bytes. Protect existing keys before replacement. |

Remaining Cloudflare gaps include token-scope discovery, build permissions, private connectors, SMTP and DNS validation, TLS lifecycle, HTTP policies, WAF, cache, origin pools, balancing, monitors, Workflows, Cron, storage bindings and telemetry. The existing wiki tools and tunnel observation remain a separate installation-specific integration.

## AWS

| Upstream setting | Contract and dependencies | Read, change, impact and verification |
| --- | --- | --- |
| [EC2 RunInstances](https://docs.aws.amazon.com/AWSEC2/latest/APIReference/API_RunInstances.html) | ImageId and InstanceType strings, MinCount and MaxCount integers. Resolve region, architecture, subnet, identity and quota first. | Describe instances, launch explicitly, then inspect status checks, volumes and network placement. |
| [ECS RegisterTaskDefinition](https://docs.aws.amazon.com/AmazonECS/latest/APIReference/API_RegisterTaskDefinition.html) | Family string and containerDefinitions array with a separate volumes collection. CPU and memory combinations depend on launch type. | Describe the definition, register a revision and update a service separately. Compare task versions, health and deployment events. |
| [Lambda CreateFunction](https://docs.aws.amazon.com/lambda/latest/api/API_CreateFunction.html) | PackageType selects Zip or Image. Zip requires a runtime and handler. The execution role is distinct from the deploying identity. | Get function configuration, update code and configuration separately, invoke the published version before alias changes. |
| [Amplify CreateApp](https://docs.aws.amazon.com/amplify/latest/APIReference/API_CreateApp.html) | Repository and buildSpec strings, environment values and branch settings. Check repository authorization and regional support. | Get app and branch, modify build policy, verify the next job revision and published output. |
| [S3 multipart](https://docs.aws.amazon.com/AmazonS3/latest/userguide/mpuoverview.html) | Upload ID and numbered binary parts. AWS recommends multipart for objects of 100 MB or larger. | List parts, complete or abort. Verify checksum and version after completion. |
| [RDS recovery](https://docs.aws.amazon.com/AmazonRDS/latest/APIReference/API_RestoreDBInstanceToPointInTime.html) | TargetDBInstanceIdentifier string and recovery time or latest-restorable selection. Recovery creates a separate instance. | Describe recovery window, restore, validate network and parameter groups and compare representative queries before cutover. |

Unmapped AWS settings include change sets, VPC, load balancing, alarm routing, fleet commands, scaling and engine-specific restore options.

## Supabase

| Upstream setting | Contract and dependencies | Read, change, impact and verification |
| --- | --- | --- |
| [CLI configuration](https://supabase.com/docs/guides/local-development/cli/config) auth.jwt_expiry | Integer seconds, CLI default 3600 and maximum 604800. Local CLI defaults do not describe the installed Hanoryx gateway. | Inspect effective config and check claims on newly issued tokens after changes. |
| [Self-hosting](https://supabase.com/docs/guides/self-hosting) and [management API](https://supabase.com/docs/reference/api/introduction) | Distinguish deployed Postgres, Auth, PostgREST and Storage components from a hosted project. Require an explicit hosted project connection for management actions. | Probe each component independently. Check a scoped query, sign-in, RLS denial and private object access. |
| [Resumable uploads](https://supabase.com/docs/guides/storage/uploads/resumable-uploads) | TUS session URL and byte offset. Validate bucket policy, installed endpoint and object limits. | Inspect offset and resume by PATCH. Check final object with an authorized identity and deny a second identity. The Hanoryx site transfer protocol is separate. |

Hosted branches, SMTP, provider credentials, migration orchestration, database recovery, bucket policy editing, Realtime and functions have no verified provider integration. The installed project's existing SQL, users and bucket controls retain their original scope.
