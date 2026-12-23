# Hanoryx Stalwart mail service

Hanoryx Cloud Service runs Stalwart as a standalone container with dedicated configuration at `/etc/stalwart` and mailbox storage at `/var/lib/stalwart` inside the container. `musebase.net` is the mail domain currently hosted by this instance.

Cloudflare Email Routing receives public SMTP for `support@musebase.net`, `postmaster@musebase.net` and `abuse@musebase.net`. All three addresses deliver to the support inbox. The `musebase-stalwart-ingress` Worker delivers raw MIME to a private Stalwart JMAP endpoint through the existing `musebase-api-hanoryx` tunnel. Hanoryx keeps all Stalwart listener mappings on IPv4 loopback. Cloudflare returns a temporary SMTP failure when delivery to Stalwart fails, allowing the sending server to retry. [Cloudflare Email Worker error handling](https://developers.cloudflare.com/email-service/api/route-emails/email-handler/#error-handling)

## Open the mailbox

- [Hanoryx Mail](https://mail.hanoryx.com/) currently runs Roundcube for the hosted mailbox. Sign in as `support@musebase.net` with the mailbox password stored in `~/.config/hanoryx/stalwart/stalwart-support.json` on the setup Mac.
- [Stalwart Admin](https://admin.mail.hanoryx.com/admin/) runs Stalwart’s built-in dashboard. Sign in as `admin@musebase.net` with the password in `~/.config/hanoryx/stalwart/stalwart-admin.json`.

For private IMAP access, run the following from the Hanoryx repository on a computer with the existing SSH access. Keep the tunnel open and configure the client machine to resolve `mail.musebase.net` to `127.0.0.1`. Use TLS IMAP on port 993.

```sh
bash -c 'source scripts/transport.sh; exec ssh "${ssh_args[@]}" -o ExitOnForwardFailure=yes -N \
  -L 127.0.0.1:993:127.0.0.1:40297 "$target"'
```

Check the current loopback mappings with `scripts/hx status 6cdbdead-5990-4cd6-aa3f-534cb06525de` if the container is redeployed. The Cloudflare VPC service targets the host HTTP mapping, currently `127.0.0.1:33511`. Stalwart obtains and renews its Let's Encrypt certificate through Cloudflare DNS-01 and publishes its own DKIM records.

## Maintain browser access

Roundcube runs as the rootless `hx-roundcube.service` under `hx-runtime` on Hanoryx. Install [the Quadlet](web/hx-roundcube.container) in `/etc/containers/systemd/users/<hx-runtime UID>/` and [its PHP configuration](web/roundcube.php) at `/etc/hanoryx-mail/roundcube.php`. For a fresh install, create the `roundcube_des_key` Podman secret as `hx-runtime` with `openssl rand -hex 12 | tr -d '\n' | podman secret create roundcube_des_key -`. Run `systemctl --user daemon-reload` and `systemctl --user restart hx-roundcube.service` as `hx-runtime`. Back up the `hx-roundcube-db` volume for webmail preferences, identities and contacts. Mail and folders live in Stalwart.

The [Cloudflare Worker configuration](web/wrangler.jsonc) publishes both browser hostnames over HTTPS using the private VPC services. Redeploy with `wrangler deploy --config deploy/stalwart/web/wrangler.jsonc`. If the Stalwart container's assigned ports change, update the Stalwart VPC service for HTTP and the Quadlet for IMAP and SMTP. The Roundcube VPC service points to Hanoryx loopback port 7468. Cloudflare issues the browser certificates for both Worker custom domains. [Cloudflare Workers custom domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)

In Stalwart, set the JMAP service hostname in **Settings → Network → Services** to `admin.mail.hanoryx.com`. That hostname is used by OAuth discovery and the dashboard. The default mail hostname remains `mail.musebase.net`. HTTP client IP tracking uses the `X-Forwarded-For` header set by the Worker. Keep the Stalwart HTTP listeners private so that only trusted callers can reach them directly.

### Preview the unified inbox

[Cypht](https://www.cypht.org/documentation/features/unified-inbox/) runs on Hanoryx as the rootless `hx-cypht.service` under `hx-runtime`. Its [Quadlet](web/hx-cypht.container) binds to loopback port 7469 and persists settings in `hx-cypht-settings`. To open it from a computer with existing SSH access, run this from the repository and keep the tunnel open.

```sh
bash -c 'source scripts/transport.sh; exec ssh "${ssh_args[@]}" -o ExitOnForwardFailure=yes -N \
  -L 127.0.0.1:7469:127.0.0.1:7469 "$target"'
```

Open [the private Cypht preview](http://127.0.0.1:7469/) and sign in with the Stalwart mailbox credential. The preview is configured for the hosted mailbox. Before connecting personal mailboxes, set up an individual Cypht login so the provider connections belong to that user. Gmail can use OAuth. Proton's IMAP and SMTP integration requires [a paid Proton plan and Proton Mail Bridge](https://proton.me/support/imap-smtp-and-pop3-setup).

## Send outbound mail

Forward the submission listener over the private SSH connection.

```sh
bash -c 'source scripts/transport.sh; exec ssh "${ssh_args[@]}" -o ExitOnForwardFailure=yes -N \
  -L 127.0.0.1:465:127.0.0.1:44207 "$target"'
```

Submit through `mail.musebase.net:465` with implicit TLS and the mailbox credentials. Stalwart uses its `local` route for hosted recipients and its `mx` route for external recipients. The latter resolves recipient MX records and connects directly on TCP 25.

The outbound SMTP identity is `smtp.musebase.net`. The IP provider must set a PTR to this name for each sending IP. Its DNS-only address records and the domain and EHLO SPF records must track the public egress addresses. Preserve the Cloudflare include in the apex SPF record for existing Email Routing. Stalwart manages its DKIM selectors. The domain publishes DMARC in monitoring mode. The default outbound TLS strategy validates certificates and uses STARTTLS when the recipient advertises it.

Use Stalwart's delivery events to check the recipient MX, STARTTLS and its final SMTP response. Confirm inbox placement and SPF, DKIM and DMARC results from the receiving mailbox. An accepted message can still land in Junk.

## Maintain routing and credentials

The setup Mac stores Stalwart's ingress key at `~/.config/hanoryx/stalwart/stalwart-cloudflare-ingress.key`.

Deploy changes with `wrangler deploy --config deploy/stalwart/cloudflare-ingress/wrangler.jsonc` from the repository. The Worker has an email handler and a private VPC binding. The Worker secret `STALWART_KEY` is an API key on the support account with `authenticate`, `jmapMailboxGet`, `jmapBlobUpload` and `jmapEmailImport`. To rotate it, create a second key with those permissions, upload it using `wrangler secret put STALWART_KEY --config deploy/stalwart/cloudflare-ingress/wrangler.jsonc`, verify receipt in the inbox and revoke the prior key. Keep the three Cloudflare routing rules aligned with the Worker recipient list.

After any cutover, send a test from an independent SMTP sender to the support address and confirm the message in the Stalwart inbox. Check the authoritative MX records and the Worker invocation if delivery fails.

## Recover the mailbox

Stalwart schedules an encrypted RocksDB snapshot daily at 03:00 UTC. Snapshots are written to `/etc/stalwart/backups` in the configuration volume. The December 22 snapshot was restored into an isolated empty data volume and copied with `config.json` to `/srv/storage/backups/musebase-stalwart/backup-20261222T144429Z`. Maintain separate copies of later complete snapshots and retain the matching pinned image. The separate decryption key was saved in `~/.config/hanoryx/stalwart/stalwart-backup.key` on the setup Mac. Restore to an empty data volume using `stalwart --config /etc/stalwart/config.json --restore-backup /path/to/backup --backup-key-file /path/to/key`. Verify mailbox access before changing the VPC binding. [Stalwart backup and restore](https://stalw.art/docs/management/backup/)
