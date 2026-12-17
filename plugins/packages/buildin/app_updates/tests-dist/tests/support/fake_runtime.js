"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.FakeUpdateRuntime = void 0;
class FakeUpdateRuntime {
    constructor() {
        this.requests = [];
        this.releaseBody = JSON.stringify({
            tag_name: "v2.0.0-preview.51",
            name: "Preview 51",
            published_at: "2026-12-10T00:00:00Z",
            body: "Nightly build",
            assets: [
                { name: "operit3-2.0.0-preview.51.apk", browser_download_url: "https://example.com/operit3.apk", size: 200000000, digest: "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" },
                { name: "checksums.txt", browser_download_url: "https://example.com/checksums.txt", size: 100 },
            ],
        });
        this.commitBody = JSON.stringify([
            { sha: "abcdef1234567890", commit: { message: "Fix the thing\n\nMore detail", committer: { date: "2026-12-10T01:00:00Z" } } },
        ]);
        this.releaseStatus = 200;
        this.installed = [];
        this.installOptions = [];
        this.installSuccess = true;
        this.installState = "completed";
        this.clock = 1700000000000;
    }
    async http(request) {
        this.requests.push(request);
        if (request.url.includes("/releases/latest")) {
            if (this.releaseStatus === 404)
                return { status: 404, body: JSON.stringify({ message: "Not Found" }), ok: false };
            if (this.releaseStatus === 403)
                return { status: 403, body: JSON.stringify({ message: "API rate limit exceeded" }), ok: false };
            return { status: 200, body: this.releaseBody ?? "{}", ok: true };
        }
        if (request.url.includes("/commits")) {
            return { status: 200, body: this.commitBody ?? "[]", ok: true };
        }
        throw new Error(`FakeUpdateRuntime: no route for ${request.url}`);
    }
    async installApp(path, options) {
        this.installed.push(path);
        this.installOptions.push(options);
        return {
            success: this.installSuccess,
            message: this.installSuccess ? "Silent update installed through Shizuku. Installed versionCode is now 2070." : "denied",
            installState: this.installState,
        };
    }
    now() {
        return this.clock;
    }
}
exports.FakeUpdateRuntime = FakeUpdateRuntime;
