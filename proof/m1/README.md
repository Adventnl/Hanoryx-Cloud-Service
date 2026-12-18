# Two-project proof

Run on Ubuntu x86_64 with Python 3, OpenSSL and rootless Podman.

```sh
cd proof/m1
python3 -c 'from stack import IMAGES; print(*IMAGES, sep="\n")' |
  while IFS= read -r image; do podman pull "$image" || exit; done
python3 verify.py
```

The proof starts a fresh shared PostgreSQL cluster with no host port, then creates project-specific SQL, Auth, REST and Storage credentials. HTTP test ports are allocated on loopback. Project A accepts fixture registration with automatic confirmation and project B uses a fixture admin-created user. The proof generates credentials at runtime and removes its PostgreSQL, storage and network resources when it exits.

It verifies project authorization across direct SQL, Auth, REST, RPC, RLS, Storage and one postgres-meta process. The PostgreSQL restore runs in a second disposable cluster with regenerated bootstrap credentials. Role definitions and database SQL are passed directly to the restore without writing backup files. The results and remaining release gates are in [PROGRESS.md](../../PROGRESS.md).

## Test locally built components

Build with the vendored upstream recipes from the repository root. Pull the default images first for any services you plan to use at their pinned release digests.

```sh
podman build -t localhost/hanoryx-auth:2.199.0 vendor/supabase/auth
podman build --build-arg VERSION=v1.98.7 -t localhost/hanoryx-storage:1.98.7 vendor/supabase/storage
podman build -t localhost/hanoryx-postgres-meta:0.100.1 vendor/supabase/postgres-meta

python3 proof/m1/verify.py \
  --auth-image localhost/hanoryx-auth:2.199.0 \
  --storage-image localhost/hanoryx-storage:1.98.7 \
  --meta-image localhost/hanoryx-postgres-meta:0.100.1
```

Each image flag is independent. Use `--rest-image` with an image built using the [upstream PostgREST Nix recipe](../../vendor/supabase/rest/nix/tools/docker/README.md) to exercise a local PostgREST build.
