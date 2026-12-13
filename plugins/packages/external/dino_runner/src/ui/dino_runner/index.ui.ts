import type {
  ComposeDslContext,
  ComposeNode,
  ComposeWebViewNavigationDecision,
  ComposeWebViewNavigationRequest,
  ComposeWebViewJavascriptInterface,
  ComposeWebViewResourceDecision,
  ComposeWebViewResourceRequest,
} from "../../../../../../types/v201/compose-dsl";
import {
  ARCADE_BONUS_TOKEN_BASE64,
  ARCADE_HOST_INTERFACE_NAME,
  ARCADE_RESOURCE_SPECS,
  ARCADE_ROUTES,
  buildArcadeNoticeHtml,
  buildScoreCsv,
  resolveArcadePathname,
} from "./page.js";

type JsonRecord = Record<string, unknown>;

function toText(value: unknown): string {
  return String(value ?? "").trim();
}

function unwrapBridgePayload(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value[0];
  }
  return value;
}

function asRecord(value: unknown): JsonRecord {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }
  return value as JsonRecord;
}

function buildEasterEggLine(score: number): string {
  if (score >= 1200) {
    return "You ran to the network boundary; beyond that is the carrier heartbeat.";
  }
  if (score >= 800) {
    return "The longer the dino runs, the worse your network speed (not really).";
  }
  if (score >= 400) {
    return "They say after the score passes four hundred, Wi-Fi starts getting quietly nervous.";
  }
  return "Losing network is not scary; the dino adapting to offline life before you is.";
}

function buildFileResponse(
  mimeType: string,
  filePath: string,
  headers?: Record<string, string>
): ComposeWebViewResourceDecision {
  return {
    action: "respond" as const,
    response: {
      mimeType,
      encoding: "UTF-8",
      statusCode: 200,
      reasonPhrase: "OK",
      headers: {
        "Cache-Control": "no-store",
        ...(headers || {}),
      },
      filePath,
    },
  };
}

function buildTextResponse(
  mimeType: string,
  text: string,
  headers?: Record<string, string>,
  statusCode = 200,
  reasonPhrase = "OK"
): ComposeWebViewResourceDecision {
  return {
    action: "respond" as const,
    response: {
      mimeType,
      encoding: "UTF-8",
      statusCode,
      reasonPhrase,
      headers: {
        "Cache-Control": "no-store",
        ...(headers || {}),
      },
      text,
    },
  };
}

function buildBase64Response(
  mimeType: string,
  base64: string,
  headers?: Record<string, string>
): ComposeWebViewResourceDecision {
  return {
    action: "respond" as const,
    response: {
      mimeType,
      encoding: "UTF-8",
      statusCode: 200,
      reasonPhrase: "OK",
      headers: {
        "Cache-Control": "no-store",
        ...(headers || {}),
      },
      base64,
    },
  };
}

export default function Screen(ctx: ComposeDslContext): ComposeNode {
  const { UI } = ctx;
  const controller = ctx.createWebViewController("dino_runner_arcade_browser");

  const [initialized, setInitialized] = ctx.useState("initialized", false);
  const [resourcesReady, setResourcesReady] = ctx.useState("resourcesReady", false);
  const [resourceError, setResourceError] = ctx.useState("resourceError", "");
  const [appHtmlPath, setAppHtmlPath] = ctx.useState("appHtmlPath", "");
  const [themeCssPath, setThemeCssPath] = ctx.useState("themeCssPath", "");
  const [consoleJsPath, setConsoleJsPath] = ctx.useState("consoleJsPath", "");
  const [spritePngPath, setSpritePngPath] = ctx.useState("spritePngPath", "");
  const [overlayScore, setOverlayScore] = ctx.useState("overlayScore", 0);
  const easterEggLine = buildEasterEggLine(overlayScore);

  async function runGameScript<T = unknown>(script: string): Promise<T | null | undefined> {
    return controller.evaluateJavascript<T>(script);
  }

  async function handlePrimaryButton(): Promise<void> {
    const result = await runGameScript<JsonRecord>(
      "window.__arcadeConsole && window.__arcadeConsole.hostPrimaryAction ? window.__arcadeConsole.hostPrimaryAction() : null"
    );
    const state = asRecord(asRecord(result).state);
    const score = Number(state.score || 0);
    if (Number.isFinite(score)) {
      setOverlayScore(score);
    }
  }

  async function handleResetButton(): Promise<void> {
    const result = await runGameScript<JsonRecord>(
      "window.__arcadeConsole && window.__arcadeConsole.hostResetBoard ? window.__arcadeConsole.hostResetBoard() : null"
    );
    const state = asRecord(asRecord(result).state);
    const score = Number(state.score || 0);
    if (Number.isFinite(score)) {
      setOverlayScore(score);
    }
  }

  async function registerJavascriptInterface(): Promise<void> {
    await controller.removeJavascriptInterface(ARCADE_HOST_INTERFACE_NAME);

    const arcadeHost: ComposeWebViewJavascriptInterface = {
      pageLog: (...args: unknown[]) => {
        const payload = unwrapBridgePayload(args[0]);
        return {
          received: true,
          payload,
          hostTime: new Date().toISOString(),
        };
      },

      updateOverlayScore: (...args: unknown[]) => {
        const payload = unwrapBridgePayload(args[0]);
        const record = asRecord(payload);
        const score = Number(record.score || 0);
        setOverlayScore(Number.isFinite(score) ? score : 0);
        return {
          applied: true,
          score: Number.isFinite(score) ? score : 0,
          syncedAt: new Date().toISOString(),
        };
      },
    };

    await controller.addJavascriptInterface(ARCADE_HOST_INTERFACE_NAME, arcadeHost);
  }

  async function bootArcadeBrowser(): Promise<void> {
    if (initialized) {
      return;
    }
    setInitialized(true);

    const [appHtml, themeCss, consoleJs, spritePng] = await Promise.all([
      ToolPkg.readResource(
        ARCADE_RESOURCE_SPECS.appHtml.key,
        ARCADE_RESOURCE_SPECS.appHtml.outputName
      ),
      ToolPkg.readResource(
        ARCADE_RESOURCE_SPECS.themeCss.key,
        ARCADE_RESOURCE_SPECS.themeCss.outputName
      ),
      ToolPkg.readResource(
        ARCADE_RESOURCE_SPECS.consoleJs.key,
        ARCADE_RESOURCE_SPECS.consoleJs.outputName
      ),
      ToolPkg.readResource(
        ARCADE_RESOURCE_SPECS.spritePng.key,
        ARCADE_RESOURCE_SPECS.spritePng.outputName
      ),
    ]);

    const resolvedAppHtml = toText(appHtml);
    const resolvedThemeCss = toText(themeCss);
    const resolvedConsoleJs = toText(consoleJs);
    const resolvedSpritePng = toText(spritePng);

    if (
      !resolvedAppHtml ||
      !resolvedThemeCss ||
      !resolvedConsoleJs ||
      !resolvedSpritePng
    ) {
      setResourceError("Mini-game web resources did not load completely.");
      return;
    }

    setAppHtmlPath(resolvedAppHtml);
    setThemeCssPath(resolvedThemeCss);
    setConsoleJsPath(resolvedConsoleJs);
    setSpritePngPath(resolvedSpritePng);
    await registerJavascriptInterface();
    setResourcesReady(true);
  }

  function buildNotFoundResponse(url: string): ComposeWebViewResourceDecision {
    return buildTextResponse(
      "text/html",
      buildArcadeNoticeHtml(
        "This level does not exist",
        `The current address did not hit the resource table, so the host composed a 404 page directly: ${url}`
      ),
      undefined,
      404,
      "Page Not Found"
    );
  }

  function handleNavigation(
    request: ComposeWebViewNavigationRequest
  ): ComposeWebViewNavigationDecision {
    const url = toText(request?.url);

    if (url === ARCADE_ROUTES.legacyStage) {
      return {
        action: "rewrite" as const,
        url: `${ARCADE_ROUTES.stage1}?from=legacy`,
        headers: {
          "X-Arcade-Rewrite": "legacy-stage",
        },
      };
    }

    if (url === ARCADE_ROUTES.lockedDoor) {
      return { action: "cancel" as const };
    }

    if (url === ARCADE_ROUTES.externalHub || url.startsWith("mailto:")) {
      return {
        action: "external" as const,
        url,
      };
    }

    return { action: "allow" as const };
  }

  function handleResourceRequest(
    request: ComposeWebViewResourceRequest
  ): ComposeWebViewResourceDecision {
    const url = toText(request?.url);
    const pathname = resolveArcadePathname(url);

    if (!pathname) {
      return { action: "allow" as const };
    }

    if (pathname === "/assets/blocked-ads.js") {
      return { action: "block" as const };
    }

    if (pathname === "/assets/theme.css") {
      return buildFileResponse("text/css", themeCssPath);
    }

    if (pathname === "/assets/arcade_theme.css") {
      return buildFileResponse("text/css", themeCssPath);
    }

    if (pathname === "/assets/live-poster.jpg") {
      return {
        action: "rewrite" as const,
        url: "https://picsum.photos/seed/arcade-browser/320/180",
      };
    }

    if (pathname === "/assets/arcade_console.js") {
      return buildFileResponse("application/javascript", consoleJsPath);
    }

    if (pathname === "/assets/chrome_dino_sprite.png") {
      return buildFileResponse("image/png", spritePngPath);
    }

    if (pathname === "/assets/bonus-token.svg") {
      return buildBase64Response("image/svg+xml", ARCADE_BONUS_TOKEN_BASE64);
    }

    if (pathname === "/downloads/scores.csv") {
      return buildTextResponse("text/csv", buildScoreCsv(), {
        "Content-Disposition": 'attachment; filename="arcade-scores.csv"',
      });
    }

    if (
      pathname === "/" ||
      pathname === "/arcade/lobby" ||
      pathname === "/arcade/stage-1" ||
      pathname === "/arcade/boss-rush"
    ) {
      return buildFileResponse("text/html", appHtmlPath);
    }

    if (pathname === "/offline/gallery") {
      return buildTextResponse(
        "text/html",
        buildArcadeNoticeHtml(
          "Offline gallery is changing exhibits",
          "This entry is deliberately kept as a host-composed page to show ordinary levels and respond(text) can coexist."
        )
      );
    }

    return buildNotFoundResponse(url);
  }

  return UI.Box(
    {
      fillMaxSize: true,
      backgroundColor: "#F7F7F7",
      onLoad: bootArcadeBrowser,
    },
    [
      resourcesReady
        ? UI.WebView({
            fillMaxSize: true,
            controller,
            key: "dino_runner_arcade_webview",
            url: ARCADE_ROUTES.lobby,
            nestedScrollInterop: true,
            javaScriptEnabled: true,
            domStorageEnabled: true,
            supportZoom: false,
            useWideViewPort: true,
            loadWithOverviewMode: true,
            onShouldOverrideUrlLoading: (
              request: ComposeWebViewNavigationRequest
            ) => handleNavigation(request),
            onInterceptRequest: (request: ComposeWebViewResourceRequest) =>
              handleResourceRequest(request),
          })
        : UI.Box(
            {
              fillMaxSize: true,
              contentAlignment: "center",
              padding: 24,
            },
            UI.Text({
              text: resourceError || "Loading local mini-game resources...",
              style: "titleMedium",
              color: "#202124",
            })
          ),
      resourcesReady
        ? UI.Column(
            {
              fillMaxSize: true,
              zIndex: 1,
              verticalArrangement: "end",
              horizontalAlignment: "center",
              padding: { horizontal: 12, vertical: 18 },
            },
            [
              UI.Box(
                {
                  fillMaxWidth: true,
                  contentAlignment: "center",
                  padding: { horizontal: 28, vertical: 12 },
                },
                UI.Text({
                  text: easterEggLine,
                  style: "bodySmall",
                  color: "#6B7280",
                })
              ),
              UI.Row(
              {
                spacing: 10,
                verticalAlignment: "center",
              },
              [
                UI.Surface(
                  {
                    onClick: handlePrimaryButton,
                    containerColor: "#5F6368EE",
                    contentColor: "#F7F7F7",
                    shape: { type: "pill" },
                    shadowElevation: 2,
                    padding: { horizontal: 22, vertical: 14 },
                  },
                  UI.Text({
                    text: "Start/Pause",
                    color: "#F7F7F7",
                    style: "labelLarge",
                  })
                ),
                UI.Surface(
                  {
                    onClick: handleResetButton,
                    containerColor: "#5F6368EE",
                    contentColor: "#F7F7F7",
                    shape: { type: "pill" },
                    shadowElevation: 2,
                    padding: { horizontal: 22, vertical: 14 },
                  },
                  UI.Text({
                    text: "Reset",
                    color: "#F7F7F7",
                    style: "labelLarge",
                  })
                ),
                UI.Surface(
                  {
                    containerColor: "#FFFFFFF0",
                    contentColor: "#202124",
                    shape: { type: "pill" },
                    shadowElevation: 1,
                    padding: { horizontal: 18, vertical: 14 },
                  },
                  UI.Text({
                    text: `Score ${overlayScore}`,
                    color: "#202124",
                    style: "labelLarge",
                  })
                ),
              ]
            ),
            ]
          )
        : UI.Spacer({ height: 0 }),
    ]
  );
}

