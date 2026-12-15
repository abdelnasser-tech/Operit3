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
  backoff and a since cursor, so reconnects replay only missed cached
  messages. UnifiedPush: distributor registration with a generated
  connection token, endpoint, message receiver with sender and token
  checks. A sender POSTs to the endpoint to wake the agent.
- Opaque wake fetch: set a fetch URL on a route and a UnifiedPush, FCM
  or unifiedpush-route push becomes only a signal. The payload is
  fetched from the configured URL, never from a sender supplied URL.
- FCM high priority wake is optional and not faked. The default build
  has no Firebase dependency or token. An operitFcm build compiles in
  firebase-messaging and takes the user's own Firebase project values in
  settings. Data-only high priority messages wake the agent.
- Polling fallback: conditional ETag and Last-Modified requests, body or
  JSON-path change detection, any interval from 5 seconds up with no
  upper cap. x-poll-interval, retry-after and x-ratelimit headers set
  the next delay. Auth headers are sent, never logged.
- Schedules: one-shot, interval, daily, cron. Exact alarms when Android
  allows them, inexact allow-while-idle otherwise. Unlimited schedules.
  Missed policy per schedule: catch up once, catch up all with a cap, or
  skip. Delivery retry until acknowledged, or a fixed retry count.
- Wake options per route, poll and schedule, independent: notification,
  open app, floating window, notify on reply. Default is silent
  background execution in a new chat, or a chosen existing chat.

## Survival

Foreground service with Open, Settings and Stop actions, a 15 minute
watchdog exact alarm, unique WorkManager periodic and expedited
one-time work, exact schedule alarms, a connectivity callback that
rebinds the webhook server and runs due polls, and a locked boot,
boot, unlock, package-replaced, quickboot, time and timezone
receiver. Locked boot re-arms alarms from a non-secret
device-protected mirror and defers dispatch to unlock. Single
instance: one engine lock, unique work names, stable alarm
identities, per-poll single flight, delivery dedup. The Core
notification Exit action sets an exited latch and cancels every
layer. Stop and the settings Off switch latch stoppedByUser. Nothing
resurrects past either latch until the user turns triggers back on.
Full design and sources: docs/background-wake.md.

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

Native settings activity: layer status, master off and on, server,
addresses, token, exact alarm and battery permissions, routes with
fetch URLs, polls with rate state, schedules, ntfy, UnifiedPush
endpoint, FCM values and token, test delivery, delivery log. Agent tools: `background_trigger_status`,
`background_trigger_log`, `background_trigger_open_settings`,
`background_trigger_create_route`, `background_trigger_create_poll`,
`background_trigger_create_schedule`, `background_trigger_list_schedules`,
`background_trigger_get_schedule`, `background_trigger_update_schedule`,
`background_trigger_enable_schedule`, `background_trigger_disable_schedule`,
`background_trigger_delete_schedule`, `background_trigger_test`.
Disable is true disable: alarm cancelled, next-fire none, definition
kept, survives restart. Delete removes the config, its alarm and its
pending deliveries only. Update is partial, untouched options are
preserved. Schedules with the `scheduler:` prefix belong to the
Scheduler panel and are refused here so they cannot resurrect.
Status and log are redacted. Secrets stay in private preferences.
