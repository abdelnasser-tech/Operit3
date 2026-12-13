import type {
  ComposeDslContext,
  ComposeNode,
} from "../../../../../types/v200/compose-dsl";
import qrcode from "../vendor/qrcode.js";
import { call } from "../rpc.js";
import {
  errorText,
  type AutoReplyParams,
  type ReplyRole,
  type Status,
} from "../model.js";

/** Renders native QR onboarding, role selection, lifecycle controls and delivery diagnostics. */
export default function settings(ctx: ComposeDslContext): ComposeNode {
  const initialized = ctx.useRef("initialized", false);
  const working = ctx.useRef("working", false);
  const [status, setStatus] = ctx.useState<Status | null>("status", null);
  const [busy, setBusy] = ctx.useState("busy", "");
  const [error, setError] = ctx.useState("error", "");
  const [message, setMessage] = ctx.useState("message", "");
  const [roles, setRoles] = ctx.useState<ReplyRole[]>("roles", []);
  const [roleError, setRoleError] = ctx.useState("roleError", "");
  const [selection, setSelection] = ctx.useState("selection", "");
  const [enabled, setEnabled] = ctx.useState("enabled", true);
  const [instruction, setInstruction] = ctx.useState("instruction", "");
  const [group, setGroup] = ctx.useState("group", "WeChat Bot");
  const [profile, setProfile] = ctx.useState("profile", "default");
  const [deadline, setDeadline] = ctx.useState("deadline", "120");
  const [verifyCode, setVerifyCode] = ctx.useState("verifyCode", "");
  const [advanced, setAdvanced] = ctx.useState("advanced", false);
  const [diagnostics, setDiagnostics] = ctx.useState("diagnostics", false);
  const [events, setEvents] = ctx.useState<string>("events", "");
  const [confirmLogout, setConfirmLogout] = ctx.useState(
    "confirmLogout",
    false,
  );
  const colors = ctx.MaterialTheme.colorScheme;

  /** Reads live state without replacing any unsaved form fields. */
  async function refresh(): Promise<void> {
    const result = await call({ action: "status" });
    if (!("status" in result)) throw new Error("WeChat status returned an invalid format.");
    setStatus(result.status);
  }

  /** Loads role choices independently so a dependency error does not hide login controls. */
  async function loadRoles(): Promise<void> {
    try {
      const result = await call({ action: "reply_roles" });
      if ("roles" in result) setRoles(result.roles);
      setRoleError("");
    } catch (failure) {
      setRoleError(errorText(failure));
    }
  }

  /** Initializes saved reply drafts once while keeping failed loads retryable. */
  async function load(): Promise<void> {
    if (initialized.current || working.current) return;
    working.current = true;
    try {
      const result = await call({ action: "status" });
      if (!("status" in result)) throw new Error("WeChat status returned an invalid format.");
      const config = result.status.autoReply.config;
      setStatus(result.status);
      setSelection(config.characterSelection);
      setEnabled(config.enabled);
      setInstruction(config.assistantInstruction);
      setGroup(config.chatGroup);
      setProfile(config.waifuProfile);
      setDeadline(String(config.aiTimeoutMs / 1000));
      initialized.current = true;
      setError("");
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      working.current = false;
    }
    await loadRoles();
  }

  /** Serializes visible actions and reports real errors without overwriting drafts. */
  async function operate(
    label: string,
    operation: () => Promise<string>,
  ): Promise<void> {
    if (working.current) return;
    working.current = true;
    setBusy(label);
    setError("");
    setMessage("");
    try {
      setMessage(await operation());
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      try {
        await refresh();
      } catch (failure) {
        setError(errorText(failure));
      }
      working.current = false;
      setBusy("");
    }
  }

  /** Validates user-facing seconds and returns the exact reply settings patch. */
  function replies(): AutoReplyParams {
    if (
      !/^\d+(?:\.\d{1,3})?$/.test(deadline) ||
      Number(deadline) < 1 ||
      Number(deadline) > 600
    ) {
      throw new Error("Reply wait time must be 1 to 600 seconds.");
    }
    if (profile.trim() === "") throw new Error("Enter the Waifu configuration name.");
    return {
      enabled,
      character_selection: selection,
      assistant_instruction: instruction,
      chat_group: group.trim(),
      waifu_profile: profile.trim(),
      ai_timeout_ms: Math.round(Number(deadline) * 1000),
    };
  }

  /** Draws supporting text with the active host theme. */
  function description(value: string): ComposeNode {
    return ctx.UI.Text({
      text: value,
      style: "bodySmall",
      color: colors.onSurfaceVariant,
    });
  }

  /** Creates an action that cannot fire twice during one pending operation. */
  function button(
    key: string,
    label: string,
    onClick: () => void | Promise<void>,
    primary = false,
  ): ComposeNode {
    return ctx.UI[primary ? "Button" : "TextButton"]({
      key,
      text: label,
      onClick,
      enabled: busy === "" && status !== null,
      fillMaxWidth: primary,
    });
  }

  /** Builds one stable editable field without coupling it to status refreshes. */
  function field(
    key: string,
    label: string,
    value: string,
    update: (value: string) => void,
    multiline = false,
  ): ComposeNode {
    return ctx.UI.OutlinedTextField({
      key,
      label,
      value,
      onValueChange: update,
      fillMaxWidth: true,
      enabled: busy === "",
      singleLine: !multiline,
      minLines: multiline ? 3 : 1,
      maxLines: multiline ? 6 : 1,
    });
  }

  /** Groups controls into a native Material surface. */
  function card(
    key: string,
    title: string,
    children: ComposeNode[],
  ): ComposeNode {
    return ctx.UI.Card(
      {
        key,
        fillMaxWidth: true,
        containerColor: colors.surfaceContainerLow,
        shape: { cornerRadius: 16 },
      },
      ctx.UI.Column({ fillMaxWidth: true, padding: 16, spacing: 12 }, [
        ctx.UI.Text({ text: title, style: "titleMedium" }),
        ...children,
      ]),
    );
  }

  ctx.useEffect(
    "statusPoll",
    () => {
      let disposed = false;
      let timer: number | null = null;
      /** Observes QR progress and runtime state only while this settings screen exists. */
      async function tick(): Promise<void> {
        try {
          if (!working.current && initialized.current) {
            const result = await call({ action: "status" });
            if (!disposed && "status" in result) setStatus(result.status);
          }
        } catch (failure) {
          if (!disposed) setError(errorText(failure));
        } finally {
          if (!disposed)
            timer = setTimeout(() => {
              void tick();
            }, 1500);
        }
      }
      timer = setTimeout(() => {
        void tick();
      }, 1500);
      return () => {
        disposed = true;
        if (timer !== null) clearTimeout(timer);
      };
    },
    [],
  );

  const labels = {
    stopped: "Bot stopped",
    connecting: "Connecting to WeChat...",
    ready: "WeChat connected",
    error: "WeChat connection failed",
  };
  const state =
    status === null ? "Reading configuration..." : labels[status.service.state];
  const choices = [
    { selection: "", name: "Follow current character" },
    { selection: "model:chat", name: "Model conversation" },
    ...roles,
  ];
  if (!choices.some((role) => role.selection === selection))
    choices.push({ selection, name: "Saved character" });
  const qrSvg = ctx.useMemo(
    "qr",
    () => {
      if (!status?.login.qrContent) return "";
      const code = qrcode(0, "M");
      code.addData(status.login.qrContent, "Byte");
      code.make();
      return code.createSvgTag({ cellSize: 4, margin: 16, scalable: true });
    },
    [status?.login.qrContent],
  );

  const connection: ComposeNode[] = [
    description(
      status?.account
        ? `Logged in Bot: ${status.account.botId}`
        : "Tap to get a QR code, scan it with WeChat and confirm.",
    ),
    button(
      "login",
      status?.account ? "Scan to log in again" : "Get login QR code",
      () =>
        operate("Getting QR code...", async () => {
          await call({ action: "login_start" });
          return "Scan the QR code with WeChat and confirm.";
        }),
      true,
    ),
  ];
  if (qrSvg !== "")
    connection.push(
      ctx.UI.Svg({ key: "qrCode", source: qrSvg, width: 260, height: 260 }),
      description(
        status?.login.state === "scaned"
          ? "Scanned; confirm in WeChat."
          : "Waiting for scan; the QR code is valid for about five minutes.",
      ),
      field(
        "qrLink",
        "Login QR code content (can copy to another device)",
        status!.login.qrContent,
        () => {},
      ),
      button("cancelLogin", "Cancel this login", () =>
        operate("Cancelling login...", async () => {
          await call({ action: "login_cancel" });
          return "QR login cancelled.";
        }),
      ),
    );
  if (status?.login.state === "need_verifycode")
    connection.push(
      field("verifyCode", "Verification code shown in WeChat", verifyCode, setVerifyCode),
      button(
        "verify",
        "Submit verification code",
        () =>
          operate("Verifying...", async () => {
            await call({ action: "login_verify", code: verifyCode });
            setVerifyCode("");
            return "Verification code submitted.";
          }),
        true,
      ),
    );
  if (status?.login.error) connection.push(description(status.login.error));
  if (status?.account)
    connection.push(button("logout", "Log out", () => setConfirmLogout(true)));
  if (confirmLogout)
    connection.push(
      description(
        "Logging out deletes the login credentials and pending messages on this device; existing native chat history is kept.",
      ),
      button("confirmLogout", "Confirm log out", () =>
        operate("Logging out...", async () => {
          await call({ action: "logout" });
          setConfirmLogout(false);
          return "Logged out of WeChat.";
        }),
      ),
      button("keepAccount", "Cancel", () => setConfirmLogout(false)),
    );

  const reply: ComposeNode[] = [
    ctx.UI.DropdownMenu(
      {
        key: "role",
        label: "Reply character",
        text: choices.find((role) => role.selection === selection)!.name,
        enabled: busy === "",
        fillMaxWidth: true,
        onClick: (index) => setSelection(choices[index].selection),
      },
      choices.map((role) =>
        ctx.UI.Text({ text: role.name, paddingVertical: 8 }),
      ),
    ),
    description(
      "Each WeChat user has an independent native chat. Character changes apply to new conversations; old ones keep their original character and history.",
    ),
    ctx.UI.Row(
      { fillMaxWidth: true, verticalAlignment: "center", spacing: 12 },
      [
        ctx.UI.Text({ text: "AI auto-reply", weight: 1 }),
        ctx.UI.Switch({
          key: "autoReply",
          checked: enabled,
          onCheckedChange: setEnabled,
          enabled: busy === "",
        }),
      ],
    ),
    ...(roleError
      ? [
          description(`Failed to read character list: ${roleError}`),
          button("reloadRoles", "Reload characters", loadRoles),
        ]
      : []),
    button("advanced", advanced ? "Collapse advanced settings" : "Advanced settings", () =>
      setAdvanced(!advanced),
    ),
  ];
  if (advanced)
    reply.push(
      field("deadline", "Reply wait time (seconds)", deadline, setDeadline),
      field("instruction", "Reply requirements", instruction, setInstruction, true),
      field("chatGroup", "Chat history grouping", group, setGroup),
      field("waifuProfile", "Waifu configuration name", profile, setProfile),
      description("Sentence splitting, typing rhythm, emotion emoji and selfie effects are configured in the Waifu plugin."),
    );
  reply.push(
    button("saveReplies", "Save reply settings", () =>
      operate("Saving settings...", async () => {
        await call({ action: "auto_configure", params: replies() });
        return "Reply settings saved.";
      }),
    ),
  );
  if (status?.listenerEnabled && status.service.state !== "error")
    reply.push(
      button(
        "stop",
        "Stop bot",
        () =>
          operate("Stopping bot...", async () => {
            await call({ action: "stop" });
            return "Bot stopped; it stays stopped next time the app starts.";
          }),
        true,
      ),
    );
  else
    reply.push(
      button(
        "start",
        "Save and start bot",
        () =>
          operate("Starting bot...", async () => {
            await call({ action: "auto_configure", params: replies() });
            await call({ action: "start" });
            return "Bot started; send a message in WeChat.";
          }),
        true,
      ),
    );

  const children: ComposeNode[] = [
    ctx.UI.Text({ text: "WeChat Bot", style: "headlineMedium" }),
    description("Scan to connect, pick a character, and chat with your Operit in WeChat."),
    card("statusCard", state, [
      description(
        `${status?.queue.size ?? 0} pending - ${status?.autoReply.repliedCount ?? 0} replied`,
      ),
      ...(busy ? [description(busy)] : []),
      ...(status?.service.error
        ? [ctx.UI.Text({ text: status.service.error, color: colors.error })]
        : []),
      ...(error ? [ctx.UI.Text({ text: error, color: colors.error })] : []),
      ...(message ? [description(message)] : []),
      ctx.UI.TextButton({
        key: "refresh",
        text: "Refresh status",
        enabled: busy === "",
        onClick: async () => {
          if (!initialized.current) await load();
          else
            await operate("Refreshing...", async () => {
              await refresh();
              return "";
            });
        },
      }),
    ]),
    card("connectionCard", "Connect WeChat", connection),
    card("replyCard", "Reply settings", reply),
  ];
  const deliveries = status?.autoReply.deliveries ?? (status?.autoReply.delivery ? [status.autoReply.delivery] : []);
  for (const [index, delivery] of deliveries.entries()) {
    children.push(
      card(`deliveryCard${index}`, "Reply status", [
        description(`User ${delivery.userId} - Message ${delivery.messageId} - Sent ${delivery.delivered} parts`),
        ctx.UI.Text({ text: delivery.error || "Replying...", color: colors.error }),
        ...(delivery.state === "failed" ? [
          description("Later auto-replies for this user are paused; other users still process. Retrying the whole request may repeat sent content; check in WeChat first."),
          button(`retryDelivery${index}`, "Retry whole request", () =>
            operate("Scheduling retry...", async () => {
              await call({ action: "delivery_resolve", resolution: "retry", message_id: delivery.messageId, user_id: delivery.userId });
              return "Retry scheduled.";
            })),
          button(`discardDelivery${index}`, "Skip this reply", () =>
            operate("Skipping...", async () => {
              await call({ action: "delivery_resolve", resolution: "discard", message_id: delivery.messageId, user_id: delivery.userId });
              return "Failed reply skipped.";
            })),
        ] : []),
      ]),
    );
  }
  children.push(
    button("diagnostics", diagnostics ? "Collapse diagnostics" : "Diagnostics", () =>
      setDiagnostics(!diagnostics),
    ),
  );
  if (diagnostics)
    children.push(
      card("diagnosticsCard", "Diagnostics", [
        description(
          `${status?.service.receivedCount ?? 0} received - ${status?.autoReply.bindingCount ?? 0} conversation bindings`,
        ),
        description(
          "The app must keep running. Login credentials stay on this device only and do not sync with the space. Stop and log out wait for the current network request to finish.",
        ),
        button("peekEvents", "View pending messages", () =>
          operate("Reading messages...", async () => {
            const result = await call({
              action: "receive",
              params: { limit: 10, consume: false },
            });
            if ("events" in result)
              setEvents(
                result.events
                  .map(
                    (event) => `${event.userId}: ${event.text || "[Media message]"}`,
                  )
                  .join("\n"),
              );
            return "";
          }),
        ),
        description(events || "No message preview."),
        button("clearEvents", "Clear pending messages", () =>
          operate("Clearing messages...", async () => {
            await call({ action: "clear" });
            setEvents("");
            return "Pending messages cleared.";
          }),
        ),
      ]),
    );
  return ctx.UI.LazyColumn(
    { fillMaxSize: true, padding: 16, spacing: 16, onLoad: load },
    children,
  );
}
