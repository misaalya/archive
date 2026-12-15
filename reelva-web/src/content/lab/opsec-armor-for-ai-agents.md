---
title: 'Opsec Armor for AI Agents'
publishedAt: '2026-12-15'
sortDate: 2026-12-15
author: 'Reelva'
tag: 'NOTES'
summary: 'Keeping AI agent traffic inside user-space Tor'
draft: false
---

AI agents with shell access will fire off `curl`, `fetch`, or Python loops straight from your home IP unless you box them in. Nothing malicious, just an agent doing what it was told <span class="kaomoji">(￣▽￣;)</span>. So we can make things *a little* safer without touching the rest of the laptop. Here are a few pieces I've been using to keep an agent's traffic and scripts contained.

Grab the **Tor Expert Bundle**[^1], unpack it into a session folder, and save a local `torrc`:

```text
SocksPort 127.0.0.1:9050 IsolateSOCKSAuth
ControlPort 127.0.0.1:9051
CookieAuthentication 1
DataDirectory /tmp/agent-tor/tor-data
Log notice file /tmp/agent-tor/tor.log
ClientOnly 1
AvoidDiskWrites 1
NumEntryGuards 3
CircuitBuildTimeout 60
MaxCircuitDirtiness 120
NewCircuitPeriod 600
LearnCircuitBuildTimeout 0
```

Start it detached and save the PID (avoid `pkill -f` <span class="kaomoji">(；￣Д￣)</span>):

```bash
setsid nohup ./tor/tor -f torrc > tor-stdout.log 2>&1 < /dev/null &
echo $! > tor.pid
disown
```

## Request wrapper

`rf.sh` forces every request through `--socks5-hostname` (keeping IP and domains away from your ISP), rotates exit nodes via `IsolateSOCKSAuth`[^2] up to 5 times on failure, and sends plain Chrome headers:

```bash
#!/usr/bin/env bash
set -euo pipefail

tmp="$(mktemp)"
trap 'rm -f "$tmp"' EXIT

for i in 1 2 3 4 5; do
  id="$(od -An -N4 -tx4 /dev/urandom | tr -d ' ')"
  if curl -q -sS \
    --socks5-hostname "r${id}x${i}:x@127.0.0.1:9050" \
    --connect-timeout 30 --max-time 45 --no-progress-meter \
    -H 'User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36' \
    -H 'Accept-Language: en-US,en;q=0.9' \
    --compressed "$@" > "$tmp" 2>/dev/null; then
    cat "$tmp"
    exit 0
  fi
  sleep 1
done
exit 1
```

Hit `check.torproject.org/api/ip` through `rf.sh` first and make sure `"IsTor": true` comes back.

## Optional safety net for bare curl

If the agent forgets `rf.sh` and runs bare `curl`, a session `.curlrc` in `/tmp/agent-tor/.curlrc` catches it:

```text
socks5-hostname = "127.0.0.1:9050"
connect-timeout = 30
max-time = 45
no-progress-meter
compressed
user-agent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
header = "Accept-Language: en-US,en;q=0.9"
```

Start the agent with `CURL_HOME` on that single command:

```bash
CURL_HOME="/tmp/agent-tor" <agent-command>
```

Your own `curl` outside that session and the agent's LLM API stay untouched. The `-q` inside `rf.sh` just stops `.curlrc` and `rf.sh` from stacking duplicate headers. Watch out though: non-bash scripts and tools outside `curl` (Python, Node, `wget`, etc.) ignore `CURL_HOME` and are not safe by default, so they still rely on Rule 2 below (`socks5h://`).

## Prompt rules

Drop a short rule block in `AGENTS.md` or the session prompt so the agent stays out of your browser cookies/logins and won't drop the proxy when Tor slows down:

<div class="quote-card">
  <div class="quote-head">
    <strong>Session opsec prompt</strong>
    <span>Drop into AGENTS.md or the session system prompt</span>
  </div>
  <p><strong>1.</strong> Before any network call, verify Tor is listening on <code>127.0.0.1:9050</code> and confirm <code>"IsTor": true</code> via <code>--socks5-hostname</code> against <code>check.torproject.org/api/ip</code>.</p>
  <p><strong>2.</strong> Route every outbound request through <code>rf.sh</code> or <code>--socks5-hostname</code> on <code>127.0.0.1:9050</code> (<code>socks5h://</code> in Python/Node). No direct fetch, no plain <code>--socks5</code>, no <code>--noproxy</code>, no local <code>dig</code> or <code>getent</code>, and no <code>curl -k</code>.</p>
  <p><strong>3.</strong> Never read or reference browser profiles, cookies, saved logins, SSH keys, or host credentials. Do not create cookie jars on disk.</p>
  <p><strong>4.</strong> Keep scripts, logs, and outputs inside the session working directory instead of scattering files across the system.</p>
  <p><strong>5.</strong> Stop background processes by exact PID. Never run broad <code>pkill -f</code> patterns that can catch the Tor daemon or your own shell.</p>
  <p><strong>6.</strong> If a target times out or blocks Tor after retries, stop and report. Never drop the proxy or fall back to a direct connection to finish the task.</p>
</div>

## Quick recap

So in short, here is what we actually do:

- Start user-space Tor just for the agent on `127.0.0.1:9050` with no root, so only agent traffic hits Tor while the rest of your laptop stays fast.
- Wrap `curl` with `rf.sh` so every request goes through `--socks5-hostname` (keeping IP and domains off your ISP), rotates exit nodes up to 5 times on failure, and sends standard Chrome headers.
- Optionally add `.curlrc` via `CURL_HOME` as a safety net when the agent slips into bare `curl`, while your own `curl` and the agent's LLM API stay untouched (`-q` in `rf.sh` stops the two from stacking duplicate headers).
- Drop a short rule block in `AGENTS.md` so the agent stays out of your browser cookies/logins and won't drop the proxy when Tor gets slow.

![OPSEC LEVEL: INFINITE](../../../gambar/e81.png)

None of this turns a home laptop into a hardened box, and we are still running into edge cases when exit nodes stall, but keeping an agent's noisy scripts separate from your own IP and browser profile is cheap enough to be worth doing <span class="kaomoji">(￣ω￣)</span>.

[^1]: Tor Project, [Tor Expert Bundle](https://www.torproject.org/download/tor/) downloads and signed `sha256sums-signed-build.txt` verification files.
[^2]: Tor Manual, [`SocksPort` and `IsolateSOCKSAuth`](https://2019.www.torproject.org/docs/tor-manual.html.en) circuit isolation flags.
