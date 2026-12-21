# Shared by the dashboard tunnel and CLI. Fail closed without Tailscale.
ts=/Applications/Tailscale.app/Contents/MacOS/Tailscale
if [[ ! -x $ts ]]; then ts=$(command -v tailscale) || { echo "Connect to Tailscale first." >&2; exit 1; }; fi
ssh_args=(-o BatchMode=yes -o ConnectTimeout=25 -o StrictHostKeyChecking=yes
  -o PreferredAuthentications=publickey -o IdentitiesOnly=yes
  -i "${HX_KEY:-$HOME/.ssh/codex_server}" -o "ProxyCommand=$ts nc %h %p")
target=${HX_SERVER:-100.82.224.18}
