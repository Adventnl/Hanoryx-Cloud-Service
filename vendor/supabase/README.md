# Supabase source in Hanoryx

| Capability | Source directory | Upstream revision | License |
| --- | --- | --- | --- |
| App authentication, users, sessions and Auth migrations | [auth](auth) | [Supabase Auth v2.199.0](https://github.com/supabase/auth/tree/0725a1d90cd9fbbb2a26f3baf18afd400a436f66) | [MIT](auth/LICENSE) |
| Object storage, buckets, signed URLs and Storage migrations | [storage](storage) | [Supabase Storage v1.98.7](https://github.com/supabase/storage/tree/e3cb234439f021bdd93cbda69c34483e439ed7e4) | [Apache 2.0](storage/LICENSE) |
| Database REST API and RPC | [rest](rest) | [PostgREST v14.18](https://github.com/PostgREST/postgrest/tree/6fafa601d13b15f9875e3a70e733ddd6f38f633e) | [MIT](rest/LICENSE) |
| Tables, columns, schemas, policies and SQL execution | [postgres-meta](postgres-meta) | [postgres-meta v0.100.1](https://github.com/supabase/postgres-meta/tree/c9dcaa87909c6d56ff72ed041f224383da281ee3) | [Apache 2.0](postgres-meta/LICENSE) |
| Studio management logic | [studio](studio) | [Supabase master snapshot](https://github.com/supabase/supabase/tree/344f0b4b71bd8f9ada2fba556b1685841abba013) | [Apache 2.0](studio/LICENSE) |

The four backend copies include upstream build inputs and tests. Upstream GitHub workflow and repository metadata directories are omitted. Studio contains the `pg-meta` SQL helpers, table and row operations, SQL editor data logic, schema and policy operations, Auth user and configuration operations, Storage bucket and object operations, and the relevant self-hosted adapters. The Studio copy retains the original paths so imports and upstream changes can be traced. Its [Compose file](studio/docker/docker-compose.yml) is the upstream version reference. Use the [two-project proof](../../proof/m1/README.md) for the Hanoryx configuration.

The Studio adapter snapshot depends on other monorepo packages and hosted API contracts. The self-hosted SQL adapter resolves its database from process-wide configuration. Hanoryx must resolve the project and scoped credentials server-side before calling postgres-meta, Auth or Storage. Browser integration is tracked in [PROGRESS.md](../../PROGRESS.md).

PostgreSQL and its backup tools come from PostgreSQL. Hanoryx owns the project registry and provisioning, owner access, project routing, deployment, host management and remote development.

## Local patches

The Auth OIDC test omits upstream Google and Azure token fixtures to avoid committing credentials. Hanoryx configuration and the isolation proof live under [proof/m1](../../proof/m1).
