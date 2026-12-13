"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = require("node:test");
const strict_1 = __importDefault(require("node:assert/strict"));
const devtools_js_1 = require("../src/devtools.js");
const config_js_1 = require("../src/config.js");
const toolbox_js_1 = require("../src/toolbox.js");
function sqliteBytes() {
    const bytes = new Array(100).fill(0);
    const magic = "SQLite format 3\0";
    for (let i = 0; i < magic.length; i++)
        bytes[i] = magic.charCodeAt(i);
    bytes[16] = 0x10;
    bytes[17] = 0x00; // page size 4096
    bytes[18] = 2;
    bytes[19] = 2; // WAL
    bytes[20] = 0;
    bytes[21] = 64;
    bytes[22] = 32;
    bytes[23] = 32;
    bytes[31] = 10; // database size pages
    bytes[43] = 7; // schema cookie
    bytes[47] = 4; // schema format
    bytes[59] = 1; // encoding UTF-8
    bytes[63] = 3; // user version
    return bytes;
}
(0, node_test_1.test)("sqlite header parses page size, WAL, encoding, versions", () => {
    const header = (0, devtools_js_1.parseSqliteHeader)(sqliteBytes());
    strict_1.default.equal(header.pageSize, 4096);
    strict_1.default.equal(header.walMode, true);
    strict_1.default.equal(header.encoding, "UTF-8");
    strict_1.default.equal(header.databaseSizePages, 10);
    strict_1.default.equal(header.schemaCookie, 7);
    strict_1.default.equal(header.schemaFormat, 4);
    strict_1.default.equal(header.userVersion, 3);
    const big = sqliteBytes();
    big[16] = 0;
    big[17] = 1;
    strict_1.default.equal((0, devtools_js_1.parseSqliteHeader)(big).pageSize, 65536);
    strict_1.default.throws(() => (0, devtools_js_1.parseSqliteHeader)((0, toolbox_js_1.textToBytes)("not a database, padded out to well over one hundred bytes for the header check in this test....................")), /Not a SQLite/);
    strict_1.default.throws(() => (0, devtools_js_1.parseSqliteHeader)([1, 2, 3]), /too small/);
});
(0, node_test_1.test)("readonly query guard allows reads and rejects writes", () => {
    strict_1.default.equal((0, devtools_js_1.validateReadonlyQuery)("SELECT * FROM t;"), "SELECT * FROM t");
    strict_1.default.equal((0, devtools_js_1.validateReadonlyQuery)("WITH x AS (SELECT 1) SELECT * FROM x"), "WITH x AS (SELECT 1) SELECT * FROM x");
    strict_1.default.equal((0, devtools_js_1.validateReadonlyQuery)("SELECT 'delete me' FROM t"), "SELECT 'delete me' FROM t");
    strict_1.default.throws(() => (0, devtools_js_1.validateReadonlyQuery)("DELETE FROM t"), /only allows/);
    strict_1.default.throws(() => (0, devtools_js_1.validateReadonlyQuery)("SELECT 1; DROP TABLE t"), /one statement/);
    strict_1.default.throws(() => (0, devtools_js_1.validateReadonlyQuery)("WITH x AS (SELECT 1) DELETE FROM t"), /write keyword DELETE/);
    strict_1.default.throws(() => (0, devtools_js_1.validateReadonlyQuery)(""), /empty/);
});
(0, node_test_1.test)("sqlite command builder covers modes, quoting, limit, formats", () => {
    const tables = (0, devtools_js_1.buildSqliteCommand)({
        binary: "sqlite3", path: "/data/app.db", mode: "tables",
        readonly: true, maxRows: 200, outputFormat: "json",
    });
    strict_1.default.match(tables, /^sqlite3 -readonly -batch -bail -json \/data\/app\.db /);
    strict_1.default.match(tables, /sqlite_master/);
    const query = (0, devtools_js_1.buildSqliteCommand)({
        binary: "sqlite3", path: "my db.sqlite", mode: "query", query: "SELECT * FROM users",
        readonly: true, maxRows: 50, outputFormat: "table",
    });
    strict_1.default.match(query, /'my db\.sqlite'/);
    strict_1.default.match(query, /LIMIT 50;/);
    const withLimit = (0, devtools_js_1.buildSqliteCommand)({
        binary: "sqlite3", path: "a.db", mode: "query", query: "SELECT * FROM users LIMIT 5",
        readonly: true, maxRows: 50, outputFormat: "csv",
    });
    strict_1.default.doesNotMatch(withLimit, /LIMIT 50/);
    strict_1.default.match(withLimit, /-csv -header/);
    const write = (0, devtools_js_1.buildSqliteCommand)({
        binary: "sqlite3", path: "a.db", mode: "query", query: "UPDATE t SET x=1",
        readonly: false, maxRows: 50, outputFormat: "list",
    });
    strict_1.default.doesNotMatch(write, /-readonly/);
    const pragma = (0, devtools_js_1.buildSqliteCommand)({
        binary: "sqlite3", path: "a.db", mode: "pragma", pragma: "table_info", table: "users",
        readonly: true, maxRows: 50, outputFormat: "json",
    });
    strict_1.default.match(pragma, /PRAGMA table_info\(/);
    strict_1.default.match(pragma, /users/);
    strict_1.default.throws(() => (0, devtools_js_1.buildSqliteCommand)({
        binary: "sqlite3", path: "a.db", mode: "schema", table: "users; DROP",
        readonly: true, maxRows: 50, outputFormat: "json",
    }), /plain identifier/);
    strict_1.default.throws(() => (0, devtools_js_1.buildSqliteCommand)({
        binary: "sqlite3", path: "a.db", mode: "query",
        readonly: true, maxRows: 50, outputFormat: "json",
    }), /query is required/);
});
const HTML = `<!doctype html><html><head><title>Old</title>
<link rel="stylesheet" href="css/main.css">
<link rel="stylesheet" href="https://cdn.example.com/x.css">
<script src="js/app.js"></script>
</head><body><!-- note --><h1>Hi</h1>
<img src="img/logo.png"><img src="img/missing.png">
<div style="background:url(img/bg.png)"></div>
</body></html>`;
(0, node_test_1.test)("html asset refs and normalization", () => {
    const refs = (0, devtools_js_1.listHtmlAssetRefs)(HTML);
    strict_1.default.deepEqual(refs.css, ["css/main.css"]);
    strict_1.default.deepEqual(refs.js, ["js/app.js"]);
    strict_1.default.deepEqual(refs.images, ["img/logo.png", "img/missing.png"]);
    strict_1.default.equal((0, devtools_js_1.normalizeAssetRef)("./a/../b.css?v=2#x"), "b.css");
    strict_1.default.equal((0, devtools_js_1.normalizeAssetRef)("/abs/path.png"), "abs/path.png");
});
(0, node_test_1.test)("html packager inlines, reports missing and external, sets meta and title", () => {
    const packaged = (0, devtools_js_1.packageHtml)(HTML, {
        "css/main.css": { text: "body{color:red}" },
        "js/app.js": { text: "console.log('</script>')" },
        "img/logo.png": { base64: "aGk=", mime: "image/png" },
        "img/bg.png": { base64: "Ymc=", mime: "image/png" },
    }, {
        inlineCss: true, inlineJs: true, inlineImages: true,
        minify: false, stripComments: true,
        title: "New <Title>", charset: "utf-8", ensureViewport: true,
    });
    strict_1.default.match(packaged.html, /<style>\nbody\{color:red\}\n<\/style>/);
    strict_1.default.match(packaged.html, /console\.log\('<\\\/script>'\)/);
    strict_1.default.match(packaged.html, /src="data:image\/png;base64,aGk="/);
    strict_1.default.match(packaged.html, /url\(data:image\/png;base64,Ymc=\)/);
    strict_1.default.match(packaged.html, /<title>New &lt;Title&gt;<\/title>/);
    strict_1.default.match(packaged.html, /<meta charset="utf-8">/);
    strict_1.default.match(packaged.html, /name="viewport"/);
    strict_1.default.doesNotMatch(packaged.html, /<!-- note -->/);
    strict_1.default.deepEqual(packaged.missing, ["img/missing.png"]);
    strict_1.default.deepEqual(packaged.skippedExternal, ["https://cdn.example.com/x.css"]);
    strict_1.default.ok(packaged.inlined.includes("css/main.css"));
    strict_1.default.ok(packaged.packagedBytes > 0);
});
(0, node_test_1.test)("html packager toggles off leave references, minify preserves pre", () => {
    const packaged = (0, devtools_js_1.packageHtml)("<html><head><link rel=\"stylesheet\" href=\"a.css\"></head><body><pre>  keep   space\n</pre>  <p>  x  </p></body></html>", { "a.css": { text: "p{}" } }, {
        inlineCss: false, inlineJs: false, inlineImages: false,
        minify: true, stripComments: false, charset: "utf-8", ensureViewport: false,
    });
    strict_1.default.match(packaged.html, /href="a\.css"/);
    strict_1.default.match(packaged.html, /<pre>  keep   space\n<\/pre>/);
    strict_1.default.deepEqual(packaged.inlined, []);
});
(0, node_test_1.test)("intent extras infer types and validate explicit types", () => {
    const extras = (0, devtools_js_1.parseIntentExtras)(JSON.stringify({
        name: "x", count: 3, ratio: 1.5, on: true,
        tags: ["a", "b"], ids: [1, 2],
        big: { type: "long", value: 9007199254740991 },
        link: { type: "uri", value: "https://example.com" },
    }));
    const byKey = Object.fromEntries(extras.map((e) => [e.key, e]));
    strict_1.default.equal(byKey.name.type, "string");
    strict_1.default.equal(byKey.count.type, "int");
    strict_1.default.equal(byKey.ratio.type, "float");
    strict_1.default.equal(byKey.on.value, "true");
    strict_1.default.equal(byKey.tags.type, "string-array");
    strict_1.default.equal(byKey.tags.value, "a,b");
    strict_1.default.equal(byKey.ids.type, "int-array");
    strict_1.default.equal(byKey.big.type, "long");
    strict_1.default.equal(byKey.link.type, "uri");
    strict_1.default.deepEqual((0, devtools_js_1.parseIntentExtras)(""), []);
    strict_1.default.throws(() => (0, devtools_js_1.parseIntentExtras)('{"x":{"type":"nope","value":1}}'), /unknown type/);
    strict_1.default.throws(() => (0, devtools_js_1.parseIntentExtras)('{"x":{"type":"int","value":1.5}}'), /must be an integer/);
    strict_1.default.throws(() => (0, devtools_js_1.parseIntentExtras)("not json"), /not valid JSON/);
});
const AM_BASE = {
    categories: [], flags: [], extras: (0, devtools_js_1.parseIntentExtras)(""),
    user: "current", wait: false,
    includeStoppedPackages: false, excludeStoppedPackages: false,
    grantReadUriPermission: false, grantWriteUriPermission: false,
    grantPersistableUriPermission: false, grantPrefixUriPermission: false,
    debugLogResolution: false, selector: false,
};
(0, node_test_1.test)("am command builder for activity, service, broadcast with every option", () => {
    const activity = (0, devtools_js_1.buildAmCommand)({
        ...AM_BASE, kind: "activity", wait: true,
        action: "android.intent.action.VIEW", dataUri: "https://example.com/a b",
        mimeType: "text/html", categories: ["android.intent.category.BROWSABLE"],
        flags: ["0x10000000", "--activity-clear-top"],
        extras: (0, devtools_js_1.parseIntentExtras)('{"from":"toolbox","n":2}'),
        grantReadUriPermission: true, user: "0",
    });
    strict_1.default.match(activity, /^am start -W -a android\.intent\.action\.VIEW -d 'https:\/\/example\.com\/a b' -t text\/html/);
    strict_1.default.match(activity, /-c android\.intent\.category\.BROWSABLE/);
    strict_1.default.match(activity, /-f 0x10000000 --activity-clear-top/);
    strict_1.default.match(activity, /--grant-read-uri-permission/);
    strict_1.default.match(activity, /--es from toolbox --ei n 2/);
    strict_1.default.match(activity, /--user 0$/);
    const broadcast = (0, devtools_js_1.buildAmCommand)({
        ...AM_BASE, kind: "broadcast", action: "com.example.PING",
        packageName: "com.example", receiverPermission: "com.example.PERM",
        includeStoppedPackages: true, user: "all",
    });
    strict_1.default.match(broadcast, /^am broadcast -a com\.example\.PING -p com\.example/);
    strict_1.default.match(broadcast, /--include-stopped-packages/);
    strict_1.default.match(broadcast, /--receiver-permission com\.example\.PERM/);
    strict_1.default.match(broadcast, /--user all$/);
    const service = (0, devtools_js_1.buildAmCommand)({ ...AM_BASE, kind: "foreground-service", component: "com.example/.SyncService" });
    strict_1.default.equal(service, "am start-foreground-service -n com.example/.SyncService");
    strict_1.default.throws(() => (0, devtools_js_1.buildAmCommand)({ ...AM_BASE, kind: "activity" }), /at least one of/);
    strict_1.default.throws(() => (0, devtools_js_1.buildAmCommand)({ ...AM_BASE, kind: "activity", action: "bad action!" }), /invalid value/);
    strict_1.default.throws(() => (0, devtools_js_1.buildAmCommand)({ ...AM_BASE, kind: "activity", action: "a.B", flags: ["rm -rf"] }), /flag must be/);
    strict_1.default.throws(() => (0, devtools_js_1.buildAmCommand)({ ...AM_BASE, kind: "activity", action: "a.B", user: "root" }), /user must be/);
});
(0, node_test_1.test)("performance parsers read proc and dumpsys output", () => {
    const stat = (0, devtools_js_1.parseProcStat)([
        "cpu  100 0 100 800 0 0 0 0 0 0",
        "cpu0 60 0 40 400 0 0 0 0 0 0",
        "cpu1 40 0 60 400 0 0 0 0 0 0",
        "processes 12345",
        "procs_running 2",
        "procs_blocked 1",
    ].join("\n"));
    strict_1.default.equal(stat.cpu.busyPercent, 20);
    strict_1.default.equal(stat.cores.length, 2);
    strict_1.default.equal(stat.cores[0].busyPercent, 20);
    strict_1.default.equal(stat.processes, 12345);
    strict_1.default.throws(() => (0, devtools_js_1.parseProcStat)("hello"), /proc\/stat/);
    const mem = (0, devtools_js_1.parseMemInfo)("MemTotal:       16384000 kB\nMemFree:         1024000 kB\nMemAvailable:    8192000 kB\nSwapTotal:       4096000 kB\nSwapFree:        4096000 kB\n");
    strict_1.default.equal(mem.totalKb, 16384000);
    strict_1.default.equal(mem.usedPercent, 50);
    strict_1.default.throws(() => (0, devtools_js_1.parseMemInfo)("hello"), /meminfo/);
    const battery = (0, devtools_js_1.parseDumpsysBattery)([
        "Current Battery Service state:",
        "  AC powered: false",
        "  USB powered: true",
        "  present: true",
        "  level: 87",
        "  scale: 100",
        "  status: 2",
        "  health: 2",
        "  voltage: 4200",
        "  temperature: 295",
        "  technology: Li-ion",
    ].join("\n"));
    strict_1.default.equal(battery.percent, 87);
    strict_1.default.equal(battery.status, "charging");
    strict_1.default.equal(battery.health, "good");
    strict_1.default.equal(battery.temperatureC, 29.5);
    strict_1.default.equal(battery.usbPowered, true);
    const command = (0, devtools_js_1.buildPerformanceCommand)(["cpu", "battery"]);
    strict_1.default.match(command, /===PERF:cpu===/);
    strict_1.default.match(command, /dumpsys battery/);
    const split = (0, devtools_js_1.splitPerformanceOutput)("===PERF:cpu===\ncpu 1 2\n===PERF:load===\n0.1 0.2 0.3\n");
    strict_1.default.equal(split.cpu, "cpu 1 2");
    strict_1.default.equal(split.load, "0.1 0.2 0.3");
    strict_1.default.throws(() => (0, devtools_js_1.buildPerformanceCommand)([]), /at least one/);
});
const UI_XML = `<?xml version="1.0" encoding="UTF-8"?>
<hierarchy rotation="0">
<node index="0" text="" resource-id="" class="android.widget.FrameLayout" package="com.example" content-desc="" bounds="[0,0][1080,2400]" clickable="false" enabled="true">
<node index="0" text="Hello &amp; welcome" resource-id="com.example:id/title" class="android.widget.TextView" package="com.example" content-desc="" bounds="[0,100][1080,200]" clickable="false" enabled="true" />
<node index="1" text="Tap me" resource-id="com.example:id/button" class="android.widget.Button" package="com.example" content-desc="Confirm" bounds="[100,300][980,420]" clickable="true" long-clickable="true" enabled="true" focused="true" />
<node index="2" text="" resource-id="com.example:id/secret" class="android.widget.EditText" package="com.example" content-desc="" bounds="[100,500][980,600]" clickable="true" enabled="true" password="true" />
</node>
</hierarchy>`;
(0, node_test_1.test)("ui hierarchy parser filters, decodes entities, marks truncation", () => {
    const all = (0, devtools_js_1.parseUiHierarchy)(UI_XML, { onlyClickable: false, onlyWithText: false, searchText: "", maxNodes: 500 });
    strict_1.default.equal(all.totalNodes, 4);
    strict_1.default.equal(all.nodes[1].text, "Hello & welcome");
    strict_1.default.equal(all.nodes[2].depth, 1);
    strict_1.default.equal(all.nodes[2].clickable, true);
    strict_1.default.equal(all.nodes[3].password, true);
    const clickable = (0, devtools_js_1.parseUiHierarchy)(UI_XML, { onlyClickable: true, onlyWithText: false, searchText: "", maxNodes: 500 });
    strict_1.default.equal(clickable.nodes.length, 2);
    const searched = (0, devtools_js_1.parseUiHierarchy)(UI_XML, { onlyClickable: false, onlyWithText: false, searchText: "confirm", maxNodes: 500 });
    strict_1.default.equal(searched.nodes.length, 1);
    strict_1.default.equal(searched.nodes[0].resourceId, "com.example:id/button");
    const capped = (0, devtools_js_1.parseUiHierarchy)(UI_XML, { onlyClickable: false, onlyWithText: false, searchText: "", maxNodes: 2 });
    strict_1.default.equal(capped.nodes.length, 2);
    strict_1.default.equal(capped.truncated, true);
    strict_1.default.throws(() => (0, devtools_js_1.parseUiHierarchy)("<html></html>", { onlyClickable: false, onlyWithText: false, searchText: "", maxNodes: 10 }), /hierarchy dump/);
    strict_1.default.equal((0, devtools_js_1.buildUiDumpCommand)("/sdcard/window_dump.xml"), "uiautomator dump /sdcard/window_dump.xml >/dev/null 2>&1; cat /sdcard/window_dump.xml");
    strict_1.default.throws(() => (0, devtools_js_1.buildUiDumpCommand)("/sdcard/x.xml; rm -rf /"), /plain device path/);
});
(0, node_test_1.test)("avatar inspection detects every Operit 1 backend from headers", () => {
    const webp = (0, toolbox_js_1.textToBytes)("RIFFxxxxWEBPVP8X").concat([10, 0, 0, 0, 0, 0, 0, 0, 0x7f, 0x02, 0x00, 0xdf, 0x01, 0x00]);
    const still = (0, devtools_js_1.inspectAvatarBytes)(webp, "a.webp");
    strict_1.default.equal(still.backend, "webp");
    strict_1.default.equal(still.animated, false);
    strict_1.default.equal(still.width, 640);
    strict_1.default.equal(still.height, 480);
    strict_1.default.equal(still.rendererAvailable, true);
    const animated = (0, devtools_js_1.inspectAvatarBytes)((0, toolbox_js_1.textToBytes)("RIFFxxxxWEBPVP8XANIM"), "a.webp");
    strict_1.default.equal(animated.animated, true);
    const mp4 = (0, devtools_js_1.inspectAvatarBytes)([0, 0, 0, 24].concat((0, toolbox_js_1.textToBytes)("ftypisom")), "a.mp4");
    strict_1.default.equal(mp4.backend, "mp4");
    strict_1.default.equal(mp4.version, "isom");
    strict_1.default.equal(mp4.rendererAvailable, true);
    const glbJson = JSON.stringify({ asset: { version: "2.0", generator: "test" }, meshes: [{}], animations: [{}, {}] });
    const glbBytes = (0, toolbox_js_1.textToBytes)("glTF").concat([2, 0, 0, 0, 0, 0, 0, 0])
        .concat([glbJson.length, 0, 0, 0]).concat((0, toolbox_js_1.textToBytes)("JSON")).concat((0, toolbox_js_1.textToBytes)(glbJson));
    const glb = (0, devtools_js_1.inspectAvatarBytes)(glbBytes, "a.glb");
    strict_1.default.equal(glb.backend, "glb");
    strict_1.default.match(glb.detail, /2 animation/);
    const fbx = (0, devtools_js_1.inspectAvatarBytes)((0, toolbox_js_1.textToBytes)("Kaydara FBX Binary  \0\x1a\0").concat([0xe8, 0x1c, 0, 0]), "a.fbx");
    strict_1.default.equal(fbx.backend, "fbx");
    strict_1.default.equal(fbx.version, "7400");
    const pmx = (0, devtools_js_1.inspectAvatarBytes)((0, toolbox_js_1.textToBytes)("PMX ").concat([0x00, 0x00, 0xc0, 0x3f, 8, 0, 1, 1, 1, 1, 1, 1]), "a.pmx");
    strict_1.default.equal(pmx.backend, "mmd-pmx");
    strict_1.default.equal(pmx.version, "1.5");
    strict_1.default.equal((0, devtools_js_1.inspectAvatarBytes)((0, toolbox_js_1.textToBytes)("Pmd\0rest of the model header"), "a.pmd").backend, "mmd-pmd");
    const dragon = (0, devtools_js_1.inspectAvatarBytes)((0, toolbox_js_1.textToBytes)(JSON.stringify({
        version: "5.6", frameRate: 24,
        armature: [{ name: "hero", animation: [{ name: "idle" }, { name: "happy" }] }],
    })), "hero_ske.json");
    strict_1.default.equal(dragon.backend, "dragonbones");
    strict_1.default.match(dragon.detail, /2 animation/);
    strict_1.default.equal(dragon.rendererAvailable, false);
    const gltf = (0, devtools_js_1.inspectAvatarBytes)((0, toolbox_js_1.textToBytes)(JSON.stringify({
        asset: { version: "2.0" }, animations: [{}],
    })), "a.gltf");
    strict_1.default.equal(gltf.backend, "gltf");
    const gif = (0, devtools_js_1.inspectAvatarBytes)((0, toolbox_js_1.textToBytes)("GIF89a").concat([0x40, 0x01, 0xc8, 0x00, 0x70, 0, 0, 0, 0, 0]), "a.gif");
    strict_1.default.equal(gif.backend, "gif");
    strict_1.default.equal(gif.width, 320);
    strict_1.default.equal(gif.height, 200);
    const png = (0, devtools_js_1.inspectAvatarBytes)([0x89].concat((0, toolbox_js_1.textToBytes)("PNG\r\n\x1a\n")).concat([0, 0, 0, 13])
        .concat((0, toolbox_js_1.textToBytes)("IHDR")).concat([0, 0, 2, 0, 0, 0, 1, 0]), "a.png");
    strict_1.default.equal(png.backend, "png");
    strict_1.default.equal(png.width, 512);
    strict_1.default.equal(png.height, 256);
    strict_1.default.equal((0, devtools_js_1.inspectAvatarBytes)((0, toolbox_js_1.textToBytes)("hello world, plain text here"), "x.bin").backend, "unknown");
    strict_1.default.equal((0, devtools_js_1.inspectAvatarBytes)([1, 2], "x").backend, "unknown");
});
(0, node_test_1.test)("avatar emotion resolution uses map, direct, fallback, then none", () => {
    const available = ["idle", "smile", "wave"];
    strict_1.default.equal((0, devtools_js_1.resolveAvatarEmotion)("happy", { happy: "smile" }, available, ["neutral", "idle"]).resolved, "smile");
    strict_1.default.equal((0, devtools_js_1.resolveAvatarEmotion)("happy", { happy: "smile" }, available, []).source, "map");
    strict_1.default.equal((0, devtools_js_1.resolveAvatarEmotion)("wave", {}, available, []).source, "direct");
    const fallback = (0, devtools_js_1.resolveAvatarEmotion)("angry", {}, available, ["neutral", "idle"]);
    strict_1.default.equal(fallback.resolved, "idle");
    strict_1.default.equal(fallback.source, "fallback");
    const none = (0, devtools_js_1.resolveAvatarEmotion)("angry", {}, ["smile"], ["neutral"]);
    strict_1.default.equal(none.resolved, null);
    strict_1.default.equal(none.source, "none");
    strict_1.default.deepEqual(none.tried, ["angry", "neutral"]);
    strict_1.default.throws(() => (0, devtools_js_1.resolveAvatarEmotion)(" ", {}, available, []), /required/);
});
(0, node_test_1.test)("help topics resolve and reject unknown topics", () => {
    strict_1.default.equal((0, devtools_js_1.helpForTopic)("").topic, "overview");
    strict_1.default.equal((0, devtools_js_1.helpForTopic)("SQL").topic, "sql");
    strict_1.default.match((0, devtools_js_1.helpForTopic)("avatar").body, /DragonBones/);
    strict_1.default.throws(() => (0, devtools_js_1.helpForTopic)("nope"), /Unknown help topic/);
});
(0, node_test_1.test)("new config defaults normalize and clamp", () => {
    const defaults = (0, config_js_1.defaultToolboxConfig)();
    strict_1.default.equal(defaults.sqliteReadonly, true);
    strict_1.default.equal(defaults.sqliteOutputFormat, "json");
    strict_1.default.equal(defaults.htmlInlineCss, true);
    strict_1.default.equal(defaults.intentUser, "current");
    strict_1.default.match(defaults.perfSections, /battery/);
    const normalized = (0, config_js_1.normalizeToolboxConfig)({
        sqliteMaxRows: 999999, sqliteOutputFormat: "yaml", toolTestRepeat: 0,
        uiMaxNodes: -5, avatarEmotionFallback: "calm", intentDryRun: true,
    });
    strict_1.default.equal(normalized.sqliteMaxRows, 999999); // no upper cap
    strict_1.default.equal(normalized.sqliteOutputFormat, "json");
    strict_1.default.equal(normalized.toolTestRepeat, 1);
    strict_1.default.equal(normalized.uiMaxNodes, 1);
    strict_1.default.equal(normalized.avatarEmotionFallback, "calm");
    strict_1.default.equal(normalized.intentDryRun, true);
});
