const TOKEN_STORAGE_KEY = "operit.pc-agent.token";

function storedToken() {
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY) || "";
  } catch {
    return "";
  }
}

export function rememberToken(token) {
  try {
    if (token) {
      window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
    }
  } catch {
    // ignore storage errors
  }
}

async function requestJson(url, options = {}, retried = false) {
  const token = storedToken();
  const response = await fetch(url, {
    method: options.method || "GET",
    headers: {
      Accept: "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.body ? { "Content-Type": "application/json" } : {})
    },
    body: options.body ? JSON.stringify(options.body) : undefined
  });

  if (response.status === 401 && !retried && typeof window.prompt === "function") {
    // Opened through the LAN address instead of loopback: the console
    // needs the API token once, then it is kept in local storage.
    const entered = window.prompt("Enter the Operit PC Agent API token");
    if (entered && entered.trim()) {
      rememberToken(entered.trim());
      return requestJson(url, options, true);
    }
  }

  const text = await response.text();
  let data = null;

  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }

  if (!response.ok) {
    throw new Error((data && data.error) || `HTTP ${response.status}`);
  }

  return data;
}

export const api = {
  getHealth() {
    return requestJson("/api/health");
  },
  getConfig() {
    return requestJson("/api/config");
  },
  updateConfig(payload) {
    return requestJson("/api/config", { method: "POST", body: payload });
  },
  getPresets() {
    return requestJson("/api/presets");
  },
  getStartupState() {
    return requestJson("/api/startup/state");
  },
  applyRecommendedBind() {
    return requestJson("/api/startup/apply_recommended_bind", { method: "POST", body: {} });
  },
  executeCommand(payload) {
    return requestJson("/api/command/execute", { method: "POST", body: payload });
  },
  listFiles(payload) {
    return requestJson("/api/file/list", { method: "POST", body: payload });
  },
  readFile(payload) {
    return requestJson("/api/file/read", { method: "POST", body: payload });
  },
  readFileSegment(payload) {
    return requestJson("/api/file/read_segment", { method: "POST", body: payload });
  },
  writeFile(payload) {
    return requestJson("/api/file/write", { method: "POST", body: payload });
  },
  editFile(payload) {
    return requestJson("/api/file/edit", { method: "POST", body: payload });
  },
  readFileBase64(payload) {
    return requestJson("/api/file/read_base64", { method: "POST", body: payload });
  },
  writeFileBase64(payload) {
    return requestJson("/api/file/write_base64", { method: "POST", body: payload });
  },
  startProcessSession(payload) {
    return requestJson("/api/process/start", { method: "POST", body: payload });
  },
  readProcessSession(payload) {
    return requestJson("/api/process/read", { method: "POST", body: payload });
  },
  writeProcessSession(payload) {
    return requestJson("/api/process/write", { method: "POST", body: payload });
  },
  resizeProcessSession(payload) {
    return requestJson("/api/process/resize", { method: "POST", body: payload });
  },
  listProcessSessions(payload) {
    return requestJson("/api/process/list", { method: "POST", body: payload });
  },
  terminateProcessSession(payload) {
    return requestJson("/api/process/terminate", { method: "POST", body: payload });
  }
};
