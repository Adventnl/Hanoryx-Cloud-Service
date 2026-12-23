# Hanoryx Stalwart mail service

This standalone Stalwart instance uses `musebase.net` as its mail domain.

Cloudflare Email Routing receives public SMTP for `support@musebase.net`, `postmaster@musebase.net` and `abuse@musebase.net`. All three addresses deliver to the support inbox. The `musebase-stalwart-ingress` Worker delivers raw MIME to a private Stalwart JMAP endpoint through the existing `musebase-api-hanoryx` tunnel. Hanoryx keeps all Stalwart listener mappings on IPv4 loopback. Cloudflare returns a temporary SMTP failure when delivery to Stalwart fails, allowing the sending server to retry. [Cloudflare Email Worker error handling](https://developers.cloudflare.com/email-service/api/route-emails/email-handler/#error-handling)

## Open the mailbox

The Stalwart username is `support@musebase.net`. The mailbox credential was saved in `~/.config/musebase/stalwart-support.json` on the setup Mac. Use the permanent administrator stored separately in `stalwart-admin.json` to manage the instance.

Run the following from the Hanoryx repository on a computer with the existing SSH access. Keep the tunnel open and configure the client machine to resolve `mail.musebase.net` to `127.0.0.1` for this private connection. For TLS IMAP, use `mail.musebase.net` on port 993. The second forward makes the Stalwart management pages available at `https://mail.musebase.net/admin`.

```sh
bash -c 'source scripts/transport.sh; exec ssh "${ssh_args[@]}" -o ExitOnForwardFailure=yes -N \
  -L 127.0.0.1:993:127.0.0.1:40297 \
  -L 127.0.0.1:443:127.0.0.1:35027 "$target"'
```

Check the current loopback mappings with `scripts/hx status 6cdbdead-5990-4cd6-aa3f-534cb06525de` if the container is redeployed. The Cloudflare VPC service targets the host HTTP mapping, currently `127.0.0.1:33511`. Stalwart obtains and renews its Let's Encrypt certificate through Cloudflare DNS-01 and publishes its own DKIM records.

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

Deploy changes with `wrangler deploy --config deploy/stalwart/cloudflare-ingress/wrangler.jsonc` from the repository. The Worker has an email handler and a private VPC binding. The Worker secret `STALWART_KEY` is an API key on the support account with `authenticate`, `jmapMailboxGet`, `jmapBlobUpload` and `jmapEmailImport`. To rotate it, create a second key with those permissions, upload it using `wrangler secret put STALWART_KEY --config deploy/stalwart/cloudflare-ingress/wrangler.jsonc`, verify receipt in the inbox and revoke the prior key. Keep the three Cloudflare routing rules aligned with the Worker recipient list.

After any cutover, send a test from an independent SMTP sender to the support address and confirm the message in the Stalwart inbox. Check the authoritative MX records and the Worker invocation if delivery fails.

## Recover the mailbox

Stalwart schedules an encrypted RocksDB snapshot daily at 03:00 UTC. Snapshots are written to `/etc/stalwart/backups` in the configuration volume. The December 22 snapshot was restored into an isolated empty data volume and copied with `config.json` to `/srv/storage/backups/musebase-stalwart/backup-20261222T144429Z`. Maintain separate copies of later complete snapshots and retain the matching pinned image. The separate decryption key was saved in `~/.config/musebase/stalwart-backup.key` on the setup Mac. Restore to an empty data volume using `stalwart --config /etc/stalwart/config.json --restore-backup /path/to/backup --backup-key-file /path/to/key`. Verify mailbox access before changing the VPC binding. [Stalwart backup and restore](https://stalw.art/docs/management/backup/)
