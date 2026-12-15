import type { TerminalProfileInfoData } from "../../../../types/v200/results";

/** Adds accurate execution-device and shell semantics to each actual chat request. */
export async function onEnvironmentPrompt(event: ToolPkg.SystemPromptComposeHookEvent): Promise<ToolPkg.PromptHookObjectResult | null> {
    const payload = event.eventPayload;
    if (payload.stage !== "after_compose_system_prompt" || payload.promptFunctionType !== "CHAT") return null;
    if (typeof payload.systemPrompt !== "string") throw new Error("Terminal environment requires the composed system prompt");
    const terminal = await Tools.System.terminal.info();
    const defaultProfile = terminal.profiles.find(profile => profile.id === terminal.defaultProfileId);
    if (!defaultProfile) throw new Error("Default terminal profile is missing from the Host catalog");
    const english = payload.useEnglish === true;
    const lines = [
        (english ? "Terminal environment (Core): " : "Terminal environment (Core): ") + terminal.platform,
        (english ? "Default: " : "Default: ") + describeProfile(defaultProfile),
    ];
    for (const profile of terminal.profiles) {
        if (profile.id !== terminal.defaultProfileId) {
            lines.push((english ? "Other: " : "Other: ") + describeProfile(profile));
        }
    }
    if (terminal.platform === "android") {
        lines.push(
            "Android host commands settings, dumpsys, getevent, pm, am, cmd, input, service and logcat " +
            "route transparently to the Android system shell (root, Shizuku shell, or app identity) " +
            "from the one-shot terminal tool with no profileId, even when the default profile is a Linux " +
            "distribution. Do not switch profiles for them and never claim the default shell cannot read " +
            "Android settings. Linux tools stay in the selected distribution; explicit profileId always wins. " +
            "Shared paths /sdcard, /storage and /data/local/tmp are the same string on both sides; guest-only " +
            "/root, /home, /usr, /etc and guest /tmp do not exist on the host. Under Shizuku shell identity an " +
            "app-private workspace cwd falls back to /sdcard. Never stage credentials in shared tmp. " +
            "android_host_diagnostics shows the selected route, identity, availability and path mapping.",
        );
    }
    const workspace = payload.metadata?.workspacePath;
    const output = payload.metadata?.outputPath;
    if (typeof workspace === "string" && workspace !== "") {
        lines.push((english ? "Directory (VFS): " : "Directory (VFS): ") + workspace);
    } else if (typeof output === "string" && output !== "") {
        lines.push((english ? "Directory (VFS): " : "Directory (VFS): ") + output);
    }
    return { systemPrompt: payload.systemPrompt + "\n\n" + lines.join("\n") };
}

/** Describes a profile using only its public identity, shell and availability. */
function describeProfile(profile: TerminalProfileInfoData): string {
    return `${profile.name} (profileId=${profile.id}, ${profile.terminal}/${profile.terminalType}, available=${profile.available})`;
}
