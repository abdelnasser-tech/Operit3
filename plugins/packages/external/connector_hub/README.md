# External Connectors

External Connectors is an independent device-level plugin and does not need Maintenance Control Center installed. Install and enable `com.operit.connector_hub`, then enable QQ Bot, WeChat Bot, or Feishu Bot as needed. A missing, disabled, or erroring channel does not block other channels.

1. Open "External Connectors" from the main sidebar "Plugins" area or the toolbox. The overview shows each Bot's connection status, and the top can switch directly to QQ, WeChat, or Feishu. WeChat starts listening after QR code scanning. For QQ and Feishu, enter the app's App ID and App Secret, and listening starts after validation succeeds. The QQ and WeChat pages' "Advanced settings" go directly to the corresponding plugin's original control interface.
2. Send the Bot a first message. The console discovers conversations, searchable by channel or name, with no need to enter a user, group, or conversation ID.
3. Open a conversation to view recent sent and received records. You can reply to the most recent inbound message, or specify a message and attach a device file. Auto-reply is turned on separately and is not automatically enabled by new integration. Previously enabled settings are kept.
4. If you also use Maintenance Control Center, bind a workspace in the original Bot app chat and enable maintenance. No second channel configuration needs to be created. When using only in-app feedback, External Connectors can also stay disabled.

The console is not a platform history archive. It shows only this device's recent inbound messages, attachment summaries, and messages submitted by the Bot to the platform starting from this version (including auto-reply, maintenance notifications, and manual sends). Outbound records distinguish "Platform accepted", "Platform rejected", and "Send result unknown", and do not mean the other party read it. When a single reply splits into multiple messages, each is recorded separately. Uncertain results such as timeout and disconnection are not resent automatically. Old-version console send records remain viewable. WeChat native voice needs duration, encoding, and sample rate specified. The console sends ordinary audio as a file. Feishu MP4 can be sent directly as native video, with optional cover. Other platform media permissions, windows, and format limits still apply.

Recently received attachments can be saved manually from the conversation, with a single-item limit of 8 MiB. The save entry accepts only real messages in the current account and current conversation. For expired attachments or insufficient permission, it does not return the original URL or key. Old records may have no savable attachment.

## Plugin interface

Declare `com.operit.connector_hub` (minimum `1.0.0`) in the manifest and use the self-contained `src/api.ts` to call `connectors.v1`. For example:

```ts
const { connectors, conversations } = await request({ action: "dashboard" });
const session = conversations[0];
if (session) {
  const history = await request({ action: "history", channel: session.channel, conversationKey: session.key });
  if (history.latestReplyKey) await request({ action: "reply", channel: session.channel, key: history.latestReplyKey, text: "Received" });
}
```

`open_chat` reuses the Bot-managed app chat. `subscribe`, `peek`, and `ack` use the host-provided calling package identity as the subscription namespace, and the caller cannot specify another consumer. `reply` and `send` submit one content type each time. QQ and Feishu can use `send` to proactively send to a discovered conversation. WeChat needs `reply` to reply to a received message. Console QQ conversations proactively send by default, and after selecting "Quote reply" they quote the specified message. For structured capabilities, see each channel plugin. Management and credential operations are for console internal use only, and the public interface does not return context tokens, raw media keys, or platform raw responses.
