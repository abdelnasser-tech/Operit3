"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.FakeTranslateRuntime = void 0;
class FakeTranslateRuntime {
    constructor() {
        this.requests = [];
        this.googleBody = JSON.stringify([[["Hola", "Hello", null, null, 1]], null, "en"]);
        this.deeplBody = JSON.stringify({ translations: [{ detected_source_language: "EN", text: "Hola" }] });
        this.failGoogle = false;
        this.failDeepl = false;
    }
    async http(request) {
        this.requests.push(request);
        if (request.url.includes("translate.googleapis.com")) {
            if (this.failGoogle)
                return { status: 500, body: "error", ok: false };
            return { status: 200, body: this.googleBody, ok: true };
        }
        if (request.url.includes("deepl.com")) {
            if (this.failDeepl)
                return { status: 401, body: JSON.stringify({ message: "Wrong API key" }), ok: false };
            const auth = request.headers?.Authorization ?? "";
            if (!auth.replace("DeepL-Auth-Key", "").trim()) {
                return { status: 401, body: JSON.stringify({ message: "No API key" }), ok: false };
            }
            return { status: 200, body: this.deeplBody, ok: true };
        }
        throw new Error(`FakeTranslateRuntime: no route for ${request.url}`);
    }
}
exports.FakeTranslateRuntime = FakeTranslateRuntime;
