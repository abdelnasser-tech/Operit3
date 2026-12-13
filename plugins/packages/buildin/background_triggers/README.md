# Background Triggers

True webhook, push, polling and exact schedules that wake the agent in a
background chat with full tools, without opening chat. Native Android code
owns the server, alarms, WorkManager work and boot receiver. This package
receives `external.trigger.received`, submits the prompt, and acknowledges
the delivery. Unacknowledged deliveries replay, duplicates are dropped.

## Sources, all independent

- Webhook server, configurable port and bind address: loopback, LAN,
  Tailscale, or all interfaces. Routes `/hook/{id}`, `/generic/{id}`,
  `/github/{id}`, `/ntfy/{id}`, `/unifiedpush/{id}`, `/test/{id}`,
  `GET /health`, authenticated `GET /`.
- Auth: bearer token, raw token, HTTP Basic password, `X-Operit-Token`
  header, or query token for senders that cannot set headers. Per-route
  token overrides the global token. GitHub routes verify
  `X-Hub-Signature-256` HMAC and support an event allowlist.
- ntfy: inbound route plus a held-open subscription stream with reconnect
  backoff. UnifiedPush: distributor registration, endpoint, message
  receiver with sender check where Android exposes it.
- Polling fallback: conditional ETag and Last-Modified requests, body or
  JSON-path change detection, exponential backoff, any interval from
  5 seconds up with no upper cap. Auth headers are sent, never logged.
- Schedules: one-shot, interval, daily, cron. Exact alarms when Android
  allows them, inexact allow-while-idle otherwise. Unlimited schedules.
  Missed policy per schedule: catch up once, catch up all with a cap, or
  skip. Delivery retry until acknowledged, or a fixed retry count.
- Wake options per route, poll and schedule, independent: notification,
  open app, floating window, notify on reply. Default is silent
  background execution in a new chat, or a chosen existing chat.

## Survival

Foreground service with Stop action, unique WorkManager periodic and
one-time work, exact alarms, and a boot, unlock, package-replaced, time
and timezone receiver. Single instance: one engine lock, unique work
names, stable alarm identities, delivery dedup. The Core notification
Exit action sets an exited latch, cancels alarms and work, and stops the
server. Opening the app or enabling triggers clears the latch.

Force-stop is the one Android state nothing can wake from until the app
is opened once. That is a platform rule for every app without root.

## Public senders

A phone behind carrier NAT has no public inbound address. Reach the
webhook through Tailscale or LAN directly, Tailscale Funnel or another
tunnel for public senders, or use ntfy and UnifiedPush as relays. GitHub
can also be watched by the polling fallback with ETag, which turns an
unchanged repo into a 304 with no agent wake.

## Replacing the root watcher

Once a GitHub route or poll is delivering, remove the workaround:
delete the watcher script and signal and state files under
`/data/local/tmp`, remove its keeper ensure row, and delete its
`/data/adb/service.d` boot hook. Nothing in this package needs root,
Shevery, a keeper, or a service.d hook, and uninstalling the app removes
its alarms, work and receivers with it.

## Settings and tools

Native settings activity: server, addresses, token, exact alarm and
battery permissions, routes, polls, schedules, ntfy, UnifiedPush, test
delivery, delivery log. Agent tools: `background_trigger_status`,
`background_trigger_log`, `background_trigger_open_settings`,
`background_trigger_create_route`, `background_trigger_create_poll`,
`background_trigger_create_schedule`, `background_trigger_test`.
Status and log are redacted. Secrets stay in private preferences.
