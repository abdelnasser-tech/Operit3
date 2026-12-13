# Layered background wake

How Operit 3 wakes the agent with the process dead, after reboot, and
from remote senders. Every layer is independent. No root, no Shevery,
no keeper script, no service.d hook.

## Layers, strongest first

1. **Foreground service** (`TriggerService`, type specialUse,
   `START_STICKY`, `stopWithTask=false`). Holds the webhook server,
   ntfy streams and the poll loop. Notification actions: Open,
   Settings, Stop. Stop latches `stoppedByUser` and turns every layer
   off until triggers are turned back on in settings. Unexpected
   destroy or task removal arms a 60 second watchdog alarm and
   expedited unique work. The Core notification Exit action latches
   `exited`, cancels alarms, watchdog and work, and stops the server.
   Opening the app clears the Exit latch only. The Off latch is
   cleared only by an explicit enable.
2. **Exact alarms** (`AlarmManager.setExactAndAllowWhileIdle`,
   `RTC_WAKEUP`) for schedules and the 15 minute watchdog. Inexact
   `setAndAllowWhileIdle` is the fallback when exact alarms are not
   allowed. `canScheduleExactAlarms()` is checked before every exact
   arm, and the battery optimization allowlist also permits exact
   alarms. Exact alarm delivery and high priority FCM are exemptions
   that may start a foreground service from the background, which is
   why the watchdog can resurrect the service after an OEM kill.
3. **WorkManager** unique periodic work (15 minute platform minimum,
   no network constraint so schedule catch-up runs offline) plus
   expedited one-time work with a run-as-normal fallback when the
   expedited quota is exhausted. Unique names make boot, settings,
   alarms and app open converge on one keeper. Single instance also
   comes from one engine lock, stable alarm PendingIntents, per-poll
   single flight, and delivery id dedup.
4. **Boot receivers**: `LOCKED_BOOT_COMPLETED` (Direct Boot aware),
   `BOOT_COMPLETED`, `USER_UNLOCKED`, `MY_PACKAGE_REPLACED`,
   `com.htc.intent.action.QUICKBOOT_POWERON`, time and timezone
   changes, and exact alarm permission state changes. Before first
   unlock only a non-secret device-protected mirror is read (latches,
   has-work, schedule alarm identities and times). Alarms are
   re-armed from the mirror and dispatch defers to unlock catch-up.
   No token, secret, prompt or payload is stored in device-protected
   storage.
5. **Connectivity callback** (`registerDefaultNetworkCallback`).
   A validated network runs due polls at once, rebinds the webhook
   server when its LAN or Tailscale address appears or changes, and
   replays pending deliveries. ntfy streams use a 90 second read
   timeout against the roughly 45 second keepalive, so a dead socket
   after a network switch reconnects with `since=<lastMessageId>`
   and replays only missed cached messages.

Force-stop is the one state nothing can wake from until the app is
opened once. That is an Android platform rule for every app.

## Remote wake paths

- **Local webhook, LAN and Tailscale.** HTTP server on a configurable
  port and bind mode (loopback, LAN, Tailscale 100.64.0.0/10, all).
  Routes `/hook/{id}`, `/generic/{id}`, `/github/{id}`, `/ntfy/{id}`,
  `/unifiedpush/{id}`, `/test/{id}`, `GET /health`, authenticated
  `GET /`. Bearer, raw, Basic, `X-Operit-Token` or query token auth.
  A public sender reaches it through Tailscale Funnel or another
  tunnel. A phone behind carrier NAT has no public inbound address.
- **GitHub webhook.** `X-Hub-Signature-256` HMAC over the raw body,
  `X-GitHub-Event` allowlist, `X-GitHub-Delivery` dedup, ping
  acknowledged without an agent wake, form-urlencoded `payload=`
  bodies unwrapped after signature verification.
- **UnifiedPush and ntfy endpoint.** Register with an installed
  distributor (ntfy, NextPush and others) using a generated
  unguessable connection token. The distributor returns an endpoint
  URL. A sender POSTs to that endpoint and the distributor wakes the
  app. Sender package and connection token are verified where
  Android exposes them. The ntfy app and server can act as the
  distributor, and direct ntfy topic subscriptions are also held
  open as JSON streams.
- **Opaque wake fetch.** Set a fetch URL on a route and the push body
  becomes only a signal. The agent payload is fetched from the
  configured URL with its configured auth header. The URL comes from
  settings, never from the sender, so a push cannot point the phone
  at an arbitrary internal address. A sender delivery id inside a
  JSON wake body dedupes redelivery. Applies to UnifiedPush, FCM and
  the `/unifiedpush/{id}` webhook route.
- **FCM high priority, optional and not faked.** The default build
  has no Firebase dependency, no google-services.json and no token,
  and settings says so. Build with `-PoperitFcm=true` to compile in
  firebase-messaging 26.0.2 and the `src/fcm` source set, create a
  Firebase project, and enter its API key, app id, project id and
  sender id in Background triggers settings. Firebase is initialized
  programmatically from those values. The sender server sends a
  data-only message with android priority high to the registration
  token shown in settings. Data-only messages reach
  `onMessageReceived` in every app state, and high priority wakes
  the device from Doze.
- **Polling fallback.** Conditional requests with `If-None-Match`
  and `If-Modified-Since`. An unchanged target is a 304 with no body
  and no agent wake. GitHub API targets get the GitHub Accept and
  API version headers. The next delay honors `x-poll-interval` as a
  floor, `retry-after` in seconds or HTTP date form, and
  `x-ratelimit-remaining: 0` with `x-ratelimit-reset`. A bare 403 or
  429 waits at least a minute with exponential backoff. Auth headers
  are sent and never logged. Rate state is persisted and shown in
  settings.

## Scheduler

Scheduler panel entries sync to native schedules with the
`scheduler:` prefix. One-shot, interval, daily and cron schedules
fire as agent execution with the process dead and after reboot, not
as a notification. Missed policy is catch up once, catch up all with
a cap, or skip. The next slot is persisted before dispatch so no
slot fires twice. Unacknowledged deliveries replay until the agent
acknowledges them, with optional retry count and delay.

## Settings, log, off, battery

Native Background triggers settings show layer status (service,
webhook, watchdog, network, exact alarms, battery exemption), a
master Off switch and turn-back-on, server and bind settings,
addresses, token, exact alarm and battery optimization requests
with list and app settings fallbacks, routes with fetch URLs, polls
with rate state, schedules, ntfy, UnifiedPush registration and
endpoint copy, FCM values and token, test deliveries, and the
redacted delivery log. Secrets stay in private preferences and are
never logged or written to the status file.

## Tests and CI

Kotlin unit tests under `android/app/src/test` run in CI through
`:app:testDebugUnitTest`, including `TriggerWakeTest` for the poll
delay policy, opaque wake plan, GitHub payload unwrap, config
redaction and has-work rules. Background Triggers node tests run in
CI as their own step.

## Sources

- Android foreground service background start restrictions and
  exemptions, including exact alarms, high priority FCM, boot and
  battery optimization exemption:
  https://developer.android.com/develop/background-work/services/fgs/restrictions-bg-start
- Android schedule alarms, exact and inexact allow-while-idle:
  https://developer.android.com/develop/background-work/services/alarms
- Android exact alarms denied by default, canScheduleExactAlarms,
  power allowlist exemption, permission state broadcast:
  https://developer.android.com/about/versions/14/changes/schedule-exact-alarms
- Android Direct Boot, locked boot, device-protected storage:
  https://developer.android.google.cn/privacy-and-security/direct-boot
- Android read network state, default network callback, validated
  capability:
  https://developer.android.com/develop/connectivity/network-ops/reading-network-state
- GitHub REST best practices, polling, x-poll-interval, conditional
  requests, 304, retry-after and x-ratelimit handling:
  https://docs.github.com/rest/guides/best-practices-for-using-the-rest-api
- UnifiedPush connector and distributor model, endpoint and message
  delivery: https://back.unifiedpush.org/kdoc/connector/org.unifiedpush.android.connector/-push-service/index.html
- ntfy subscribe API, JSON stream, since cursor, poll:
  https://github.com/dgtlmoon/ntfy/blob/HEAD/docs/subscribe/api.md
- FCM receive messages, data-only messages, onMessageReceived
  window and WorkManager handoff:
  https://firebase.google.com/docs/cloud-messaging/android/receive-messages
- Firebase programmatic initialization with FirebaseOptions:
  https://firebase.google.com/docs/projects/multiprojects
- firebase-messaging versions:
  https://mvnrepository.com/artifact/com.google.firebase/firebase-messaging
