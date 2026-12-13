const RESOURCES = {
  en: {
    language: {
      english: "English",
    },
    ui: {
      title: "Operit PC Agent Console",
      subtitle: "Windows bridge for mobile integration, secure HTTP relay, and command validation"
    },
    nav: {
      wizard: "Setup Wizard",
      commands: "Commands",
      manage: "Manage",
      settings: "Settings"
    },
    action: {
      refreshAll: "Refresh All",
      refreshHealth: "Refresh Health",
      runPreset: "Run Preset",
      runRaw: "Run Raw",
      refreshSessions: "Refresh Sessions",
      createSession: "New Session",
      creating: "Creating...",
      closeSession: "Close",
      closing: "Closing...",
      sendInput: "Send",
      sendCtrlC: "Send Ctrl+C",
      sending: "Sending...",
      saveConfig: "Save Config",
      runOpenSshSetup: "Run Verification",
      saveAndNext: "Save and Next",
      generateMobileSnippet: "Generate Mobile Snippet",
      copyJson: "Copy JSON",
      copyEnv: "Copy ENV",
      oneClickFill: "One-click Fill",
      copyPayload: "Copy",
      toggleAdvancedShow: "Advanced",
      toggleAdvancedHide: "Hide Advanced",
      toCommands: "Go to Commands",
      toSettings: "Go to Settings",
      applyRecommendedBind: "Use Recommended IPv4 and Restart",
      applyingRecommendedBind: "Applying and Restarting...",
      dismiss: "Dismiss",
      working: "Working...",
      running: "Running...",
      refreshing: "Refreshing..."
    },
    status: {
      host: "Host",
      lanIp: "LAN IPv4",
      pid: "PID",
      uptime: "Uptime",
      ssh: "Mode",
      version: "Version",
      unknown: "unknown",
      ready: "Ready",
      loading: "Loading config and health data...",
      healthRefreshed: "Health refreshed",
      healthRefreshFailed: "Health refresh failed: {error}",
      dataRefreshed: "Data refreshed",
      refreshFailed: "Refresh failed: {error}",
      initializationFailed: "Initialization failed: {error}"
    },
    startup: {
      title: "Startup Recovery",
      bindUnavailableMessage:
        "Configured bind address {configuredBind} is unavailable. Service is temporarily running on {runtimeBind}. Recommended IPv4: {recommendedBind}.",
      bindUnavailableMeta: "Detected IPv4 candidates: {ipv4Candidates}"
    },
    card: {
      healthTitle: "Health Status",
      healthSubtitle: "Agent runtime, bind target and HTTP relay status",
      commandTitle: "Command Runner",
      commandSubtitle: "Run preset commands or raw commands",
      manageTitle: "Session Management",
      manageSubtitle: "View all remote process sessions and close running ones",
      configTitle: "Configuration",
      configSubtitle: "Manage bind address, token, timeout and allowed presets",
      openSshTitle: "Verification",
      openSshSubtitle: "Use command presets to verify HTTP relay"
    },
    panel: {
      presetMode: "Preset Mode",
      rawMode: "Raw Mode",
      allowedPresets: "Allowed Presets"
    },
    wizard: {
      title: "Mobile Integration Wizard",
      subtitle: "Use this guided flow to configure PC-side bridge and generate mobile-side env values.",
      stepNav1: "1. Base Config",
      stepNav2: "2. Mobile Fill",
      step1Title: "Step 1: Make PC reachable from phone",
      step1Desc: "Use LAN IPv4 for bind address (for example 192.168.x.x). Keep port default unless needed. API token is required.",
      step1Hint: "Do not use 127.0.0.1 for phone access. Restart service after changing bind address or port.",
      step2Title: "Step 2: Mobile Paste Config",
      step2Desc: "Use one-click fill, then copy the config text to mobile app.",
      oneClickTitle: "Config Text",
      oneClickDesc: "Auto-fills available values and generates text for mobile paste.",
      advancedTitle: "Advanced override",
      mobileJsonTitle: "Configuration Text",
      mobileEnvTitle: "Configuration Text"
    },
    field: {
      token: "Token",
      preset: "Preset",
      shell: "Shell",
      command: "Command",
      pid: "PID",
      createdAt: "Created At",
      updatedAt: "Updated At",
      exitCode: "Exit Code",
      commandPreview: "Command",
      includeExitedSessions: "Include exited sessions",
      startShell: "Shell",
      startCommand: "Startup Command",
      currentSession: "Current Session",
      status: "Status",
      bindAddress: "Bind Address",
      port: "Port",
      maxCommandTimeoutMs: "Max Command Timeout (ms)",
      apiToken: "API Token",
      windowsAgentBaseUrl: "WINDOWS_AGENT_BASE_URL",
      windowsAgentToken: "WINDOWS_AGENT_TOKEN",
      windowsAgentDefaultShell: "WINDOWS_AGENT_DEFAULT_SHELL",
      windowsAgentTimeoutMs: "WINDOWS_AGENT_TIMEOUT_MS"
    },
    placeholder: {
      tokenRequiredWhenApiTokenEnabled: "Required",
      rawCommandExample: "Example: Get-Process | Select-Object -First 5 Name,Id",
      apiTokenEmptyDisable: "Leave empty to auto-generate a new token",
      noPresetsAvailable: "(no presets available)",
      loadingPresets: "(loading...)",
      mobileHost: "LAN IP or reachable host, not 127.0.0.1 for phone",
      mobileBaseUrl: "Example: http://192.168.1.8:58321",
      passwordOrPrivateKey: "Provide password or private key",
      startCommand: "Optional. Leave empty to open plain shell",
      terminalInput: "Type command input and submit"
    },
    preset: {
      disabledSuffix: " (disabled)"
    },
    message: {
      configSaved: "Configuration saved",
      configSavedRestartRequired: "Configuration saved. Restart service is required because bind address or port changed.",
      configSaveFailed: "Failed to save config: {error}",
      openSshFinished: "Verification finished",
      openSshWarn: "Verification returned warnings",
      openSshFailed: "Verification failed: {error}",
      openSshRequiresAdmin: "",
      openSshElevationCancelled: "",
      openSshBlockedByPolicy: "",
      presetFinished: "Preset command finished",
      presetWarn: "Preset command returned warnings",
      presetFailed: "Preset command failed: {error}",
      rawFinished: "Raw command finished",
      rawWarn: "Raw command returned warnings",
      rawFailed: "Raw command failed: {error}",
      sessionsRefreshed: "Session list refreshed ({count})",
      sessionsRefreshFailed: "Session list refresh failed: {error}",
      sessionCreated: "Session created: {sessionId}",
      sessionCreateFailed: "Session create failed: {error}",
      sessionClosed: "Session closed: {sessionId}",
      sessionCloseWarn: "Session close finished with warning: {sessionId}",
      sessionCloseFailed: "Session close failed: {error}",
      inputSent: "Input sent",
      inputSendFailed: "Input send failed: {error}",
      ctrlCSent: "Ctrl+C sent",
      terminalInitFailed: "Terminal init failed: {error}",
      terminalInteractive: "Interactive mode: type directly in terminal window",
      terminalReadonlyExited: "Session is not running, terminal is read-only",
      selectSessionFirst: "Select a session first",
      selectSessionHint: "Select a session from the left list to start interaction",
      terminalNoOutput: "(no output yet)",
      outputTruncated: "Earlier output was truncated by server buffer",
      noSessions: "No sessions",
      wizardStep1Done: "Step 1 completed",
      mobileSnippetGenerated: "Mobile snippet generated",
      oneClickFilled: "Auto fill completed",
      copyPayloadSuccess: "Copied",
      copyJsonSuccess: "Copied",
      copyEnvSuccess: "Copied",
      copyFailed: "Copy failed: {error}",
      startupApplyRestarting: "Applied bind address {bindAddress}. Restarting service...",
      startupApplyFailed: "Failed to apply recommended IPv4: {error}"
    },
    error: {
      unknown: "Unknown error"
    }
  }
};

function getByPath(target, path) {
  return String(path)
    .split(".")
    .reduce((current, key) => (current && Object.prototype.hasOwnProperty.call(current, key) ? current[key] : undefined), target);
}

function interpolate(template, values) {
  if (!values) {
    return template;
  }

  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, key) => {
    if (Object.prototype.hasOwnProperty.call(values, key)) {
      return String(values[key]);
    }
    return match;
  });
}

export function createI18n() {
  function t(key, values) {
    const text = getByPath(RESOURCES.en, key);
    if (typeof text === "string") {
      return interpolate(text, values);
    }
    return key;
  }

  return { t };
}
