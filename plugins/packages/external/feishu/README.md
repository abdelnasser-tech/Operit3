# Feishu Bot

Feishu Bot uses a Feishu self-built app and the official long-connection event protocol, with no public callback URL needed. It needs an Operit host version supporting binary WebSocket.

1. In the Feishu Open Platform, create an enterprise self-built app and enable bot capability. For event subscription method, choose "Use long connection to receive events", add "Receive message" `im.message.receive_v1`, and configure receive, send message, and read message resource permissions for private chat or group chat scenes. Publish a version and complete approval under organization rules.
2. In Operit, enable "Feishu Bot" and "External Connectors". In the console Feishu tab, enter the App ID and App Secret and connect. When Feishu requires establishing a connection before the long-connection configuration can be saved, connect first, then return to the Open Platform to save and publish the configuration.
3. Chat privately with the bot, or add the bot to an accessible group chat and send a message. The console discovers that conversation automatically. AI auto-reply for private chat and group chat is enabled separately and is off by default. Group chat responds only to user messages explicitly @ mentioning this app's bot and replies in a thread under the @ mentioned message. When only group @ is needed, use `im:message.group_at_msg:readonly` without applying to read all group messages.

In the same conversation, a new message that can trigger auto-reply interrupts the old reply, and of multiple pending reply messages only the latest is processed. Inbound messages are still stored in conversation history.

The Bot supports text, rich text body, image, voice, video, and file inbound. Auto-reply hands downloadable attachments to the current chat model and sends only the completed text answer. Whether the model can understand audio, video, or documents depends on its capability and host processors. Manual reply and `channel.v1` support uploading images, Opus voice, MP4 video (cover optional), and files. Rich text or interactive cards can also be sent through the API. Card click callbacks, calendar, and cloud document operations do not belong to this message connector.

For online verification, confirm one by one on a test app: private chat and group messages appear in the console; redelivery of the same event does not display twice; reply separately from image, voice, video, and file; and the long connection re-establishes after network recovery. The App Secret is entered only in the local console and does not need to be pasted into chat.

Protocol references: Feishu Open Platform `im/v1/message` and `im/v1/message_resource` documentation, and the Feishu official Node SDK `larksuite/node-sdk` `ws-client` and `pbbp2` frame definitions.
