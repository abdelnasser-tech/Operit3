"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.saveDocumentTranslateConfig = exports.loadDocumentTranslateConfig = void 0;
exports.registerToolPkg = registerToolPkg;
exports.defaultRuntime = defaultRuntime;
const config_1 = require("./config");
Object.defineProperty(exports, "loadDocumentTranslateConfig", { enumerable: true, get: function () { return config_1.loadDocumentTranslateConfig; } });
Object.defineProperty(exports, "saveDocumentTranslateConfig", { enumerable: true, get: function () { return config_1.saveDocumentTranslateConfig; } });
function defaultRuntime() {
    return {
        async http(request) {
            const response = await Tools.Net.http({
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
function registerToolPkg() {
    return true;
}
