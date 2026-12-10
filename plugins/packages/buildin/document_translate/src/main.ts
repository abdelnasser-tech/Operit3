import { loadDocumentTranslateConfig, saveDocumentTranslateConfig } from "./config";
import type { HttpRequest, HttpResponse, TranslateRuntime } from "./translate";

function defaultRuntime(): TranslateRuntime {
  return {
    async http(request: HttpRequest): Promise<HttpResponse> {
      const response: any = await Tools.Net.http({
        url: request.url,
        method: request.method,
        headers: request.headers,
        body: request.body,
      });
      return {
        status: typeof response?.statusCode === "number" ? response.statusCode : 0,
        body: String(response?.content ?? ""),
        ok: typeof response?.statusCode === "number" && response.statusCode >= 200 && response.statusCode < 300,
      };
    },
  };
}

/** Registers the package. No hooks: translation only runs when the model or user asks for it. */
export function registerToolPkg(): boolean {
  return true;
}

export { loadDocumentTranslateConfig, saveDocumentTranslateConfig, defaultRuntime };
