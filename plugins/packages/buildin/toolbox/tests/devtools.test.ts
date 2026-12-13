import { test } from "node:test";
import assert from "node:assert/strict";

import {
  buildAmCommand, buildPerformanceCommand, buildSqliteCommand, buildUiDumpCommand,
  helpForTopic, inspectAvatarBytes, listHtmlAssetRefs, normalizeAssetRef,
  packageHtml, parseDumpsysBattery, parseIntentExtras, parseMemInfo,
  parseProcStat, parseSqliteHeader, parseUiHierarchy, resolveAvatarEmotion,
  splitPerformanceOutput, validateReadonlyQuery,
} from "../src/devtools.js";
import { defaultToolboxConfig, normalizeToolboxConfig } from "../src/config.js";
import { textToBytes } from "../src/toolbox.js";

function sqliteBytes(): number[] {
  const bytes = new Array(100).fill(0);
  const magic = "SQLite format 3\0";
  for (let i = 0; i < magic.length; i++) bytes[i] = magic.charCodeAt(i);
  bytes[16] = 0x10; bytes[17] = 0x00; // page size 4096
  bytes[18] = 2; bytes[19] = 2; // WAL
  bytes[20] = 0; bytes[21] = 64; bytes[22] = 32; bytes[23] = 32;
  bytes[31] = 10; // database size pages
  bytes[43] = 7; // schema cookie
  bytes[47] = 4; // schema format
  bytes[59] = 1; // encoding UTF-8
  bytes[63] = 3; // user version
  return bytes;
}

test("sqlite header parses page size, WAL, encoding, versions", () => {
  const header = parseSqliteHeader(sqliteBytes());
  assert.equal(header.pageSize, 4096);
  assert.equal(header.walMode, true);
  assert.equal(header.encoding, "UTF-8");
  assert.equal(header.databaseSizePages, 10);
  assert.equal(header.schemaCookie, 7);
  assert.equal(header.schemaFormat, 4);
  assert.equal(header.userVersion, 3);
  const big = sqliteBytes();
  big[16] = 0; big[17] = 1;
  assert.equal(parseSqliteHeader(big).pageSize, 65536);
  assert.throws(() => parseSqliteHeader(textToBytes("not a database, padded out to well over one hundred bytes for the header check in this test....................")), /Not a SQLite/);
  assert.throws(() => parseSqliteHeader([1, 2, 3]), /too small/);
});

test("readonly query guard allows reads and rejects writes", () => {
  assert.equal(validateReadonlyQuery("SELECT * FROM t;"), "SELECT * FROM t");
  assert.equal(validateReadonlyQuery("WITH x AS (SELECT 1) SELECT * FROM x"), "WITH x AS (SELECT 1) SELECT * FROM x");
  assert.equal(validateReadonlyQuery("SELECT 'delete me' FROM t"), "SELECT 'delete me' FROM t");
  assert.throws(() => validateReadonlyQuery("DELETE FROM t"), /only allows/);
  assert.throws(() => validateReadonlyQuery("SELECT 1; DROP TABLE t"), /one statement/);
  assert.throws(() => validateReadonlyQuery("WITH x AS (SELECT 1) DELETE FROM t"), /write keyword DELETE/);
  assert.throws(() => validateReadonlyQuery(""), /empty/);
});

test("sqlite command builder covers modes, quoting, limit, formats", () => {
  const tables = buildSqliteCommand({
    binary: "sqlite3", path: "/data/app.db", mode: "tables",
    readonly: true, maxRows: 200, outputFormat: "json",
  });
  assert.match(tables, /^sqlite3 -readonly -batch -bail -json \/data\/app\.db /);
  assert.match(tables, /sqlite_master/);
  const query = buildSqliteCommand({
    binary: "sqlite3", path: "my db.sqlite", mode: "query", query: "SELECT * FROM users",
    readonly: true, maxRows: 50, outputFormat: "table",
  });
  assert.match(query, /'my db\.sqlite'/);
  assert.match(query, /LIMIT 50;/);
  const withLimit = buildSqliteCommand({
    binary: "sqlite3", path: "a.db", mode: "query", query: "SELECT * FROM users LIMIT 5",
    readonly: true, maxRows: 50, outputFormat: "csv",
  });
  assert.doesNotMatch(withLimit, /LIMIT 50/);
  assert.match(withLimit, /-csv -header/);
  const write = buildSqliteCommand({
    binary: "sqlite3", path: "a.db", mode: "query", query: "UPDATE t SET x=1",
    readonly: false, maxRows: 50, outputFormat: "list",
  });
  assert.doesNotMatch(write, /-readonly/);
  const pragma = buildSqliteCommand({
    binary: "sqlite3", path: "a.db", mode: "pragma", pragma: "table_info", table: "users",
    readonly: true, maxRows: 50, outputFormat: "json",
  });
  assert.match(pragma, /PRAGMA table_info\(/); assert.match(pragma, /users/);
  assert.throws(() => buildSqliteCommand({
    binary: "sqlite3", path: "a.db", mode: "schema", table: "users; DROP",
    readonly: true, maxRows: 50, outputFormat: "json",
  }), /plain identifier/);
  assert.throws(() => buildSqliteCommand({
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

test("html asset refs and normalization", () => {
  const refs = listHtmlAssetRefs(HTML);
  assert.deepEqual(refs.css, ["css/main.css"]);
  assert.deepEqual(refs.js, ["js/app.js"]);
  assert.deepEqual(refs.images, ["img/logo.png", "img/missing.png"]);
  assert.equal(normalizeAssetRef("./a/../b.css?v=2#x"), "b.css");
  assert.equal(normalizeAssetRef("/abs/path.png"), "abs/path.png");
});

test("html packager inlines, reports missing and external, sets meta and title", () => {
  const packaged = packageHtml(HTML, {
    "css/main.css": { text: "body{color:red}" },
    "js/app.js": { text: "console.log('</script>')" },
    "img/logo.png": { base64: "aGk=", mime: "image/png" },
    "img/bg.png": { base64: "Ymc=", mime: "image/png" },
  }, {
    inlineCss: true, inlineJs: true, inlineImages: true,
    minify: false, stripComments: true,
    title: "New <Title>", charset: "utf-8", ensureViewport: true,
  });
  assert.match(packaged.html, /<style>\nbody\{color:red\}\n<\/style>/);
  assert.match(packaged.html, /console\.log\('<\\\/script>'\)/);
  assert.match(packaged.html, /src="data:image\/png;base64,aGk="/);
  assert.match(packaged.html, /url\(data:image\/png;base64,Ymc=\)/);
  assert.match(packaged.html, /<title>New &lt;Title&gt;<\/title>/);
  assert.match(packaged.html, /<meta charset="utf-8">/);
  assert.match(packaged.html, /name="viewport"/);
  assert.doesNotMatch(packaged.html, /<!-- note -->/);
  assert.deepEqual(packaged.missing, ["img/missing.png"]);
  assert.deepEqual(packaged.skippedExternal, ["https://cdn.example.com/x.css"]);
  assert.ok(packaged.inlined.includes("css/main.css"));
  assert.ok(packaged.packagedBytes > 0);
});

test("html packager toggles off leave references, minify preserves pre", () => {
  const packaged = packageHtml(
    "<html><head><link rel=\"stylesheet\" href=\"a.css\"></head><body><pre>  keep   space\n</pre>  <p>  x  </p></body></html>",
    { "a.css": { text: "p{}" } },
    {
      inlineCss: false, inlineJs: false, inlineImages: false,
      minify: true, stripComments: false, charset: "utf-8", ensureViewport: false,
    },
  );
  assert.match(packaged.html, /href="a\.css"/);
  assert.match(packaged.html, /<pre>  keep   space\n<\/pre>/);
  assert.deepEqual(packaged.inlined, []);
});

test("intent extras infer types and validate explicit types", () => {
  const extras = parseIntentExtras(JSON.stringify({
    name: "x", count: 3, ratio: 1.5, on: true,
    tags: ["a", "b"], ids: [1, 2],
    big: { type: "long", value: 9007199254740991 },
    link: { type: "uri", value: "https://example.com" },
  }));
  const byKey = Object.fromEntries(extras.map((e) => [e.key, e]));
  assert.equal(byKey.name.type, "string");
  assert.equal(byKey.count.type, "int");
  assert.equal(byKey.ratio.type, "float");
  assert.equal(byKey.on.value, "true");
  assert.equal(byKey.tags.type, "string-array");
  assert.equal(byKey.tags.value, "a,b");
  assert.equal(byKey.ids.type, "int-array");
  assert.equal(byKey.big.type, "long");
  assert.equal(byKey.link.type, "uri");
  assert.deepEqual(parseIntentExtras(""), []);
  assert.throws(() => parseIntentExtras('{"x":{"type":"nope","value":1}}'), /unknown type/);
  assert.throws(() => parseIntentExtras('{"x":{"type":"int","value":1.5}}'), /must be an integer/);
  assert.throws(() => parseIntentExtras("not json"), /not valid JSON/);
});

const AM_BASE = {
  categories: [] as string[], flags: [] as string[], extras: parseIntentExtras(""),
  user: "current", wait: false,
  includeStoppedPackages: false, excludeStoppedPackages: false,
  grantReadUriPermission: false, grantWriteUriPermission: false,
  grantPersistableUriPermission: false, grantPrefixUriPermission: false,
  debugLogResolution: false, selector: false,
};

test("am command builder for activity, service, broadcast with every option", () => {
  const activity = buildAmCommand({
    ...AM_BASE, kind: "activity", wait: true,
    action: "android.intent.action.VIEW", dataUri: "https://example.com/a b",
    mimeType: "text/html", categories: ["android.intent.category.BROWSABLE"],
    flags: ["0x10000000", "--activity-clear-top"],
    extras: parseIntentExtras('{"from":"toolbox","n":2}'),
    grantReadUriPermission: true, user: "0",
  });
  assert.match(activity, /^am start -W -a android\.intent\.action\.VIEW -d 'https:\/\/example\.com\/a b' -t text\/html/);
  assert.match(activity, /-c android\.intent\.category\.BROWSABLE/);
  assert.match(activity, /-f 0x10000000 --activity-clear-top/);
  assert.match(activity, /--grant-read-uri-permission/);
  assert.match(activity, /--es from toolbox --ei n 2/);
  assert.match(activity, /--user 0$/);

  const broadcast = buildAmCommand({
    ...AM_BASE, kind: "broadcast", action: "com.example.PING",
    packageName: "com.example", receiverPermission: "com.example.PERM",
    includeStoppedPackages: true, user: "all",
  });
  assert.match(broadcast, /^am broadcast -a com\.example\.PING -p com\.example/);
  assert.match(broadcast, /--include-stopped-packages/);
  assert.match(broadcast, /--receiver-permission com\.example\.PERM/);
  assert.match(broadcast, /--user all$/);

  const service = buildAmCommand({ ...AM_BASE, kind: "foreground-service", component: "com.example/.SyncService" });
  assert.equal(service, "am start-foreground-service -n com.example/.SyncService");

  assert.throws(() => buildAmCommand({ ...AM_BASE, kind: "activity" }), /at least one of/);
  assert.throws(() => buildAmCommand({ ...AM_BASE, kind: "activity", action: "bad action!" }), /invalid value/);
  assert.throws(() => buildAmCommand({ ...AM_BASE, kind: "activity", action: "a.B", flags: ["rm -rf"] }), /flag must be/);
  assert.throws(() => buildAmCommand({ ...AM_BASE, kind: "activity", action: "a.B", user: "root" }), /user must be/);
});

test("performance parsers read proc and dumpsys output", () => {
  const stat = parseProcStat([
    "cpu  100 0 100 800 0 0 0 0 0 0",
    "cpu0 60 0 40 400 0 0 0 0 0 0",
    "cpu1 40 0 60 400 0 0 0 0 0 0",
    "processes 12345",
    "procs_running 2",
    "procs_blocked 1",
  ].join("\n"));
  assert.equal(stat.cpu.busyPercent, 20);
  assert.equal(stat.cores.length, 2);
  assert.equal(stat.cores[0].busyPercent, 20);
  assert.equal(stat.processes, 12345);
  assert.throws(() => parseProcStat("hello"), /proc\/stat/);

  const mem = parseMemInfo("MemTotal:       16384000 kB\nMemFree:         1024000 kB\nMemAvailable:    8192000 kB\nSwapTotal:       4096000 kB\nSwapFree:        4096000 kB\n");
  assert.equal(mem.totalKb, 16384000);
  assert.equal(mem.usedPercent, 50);
  assert.throws(() => parseMemInfo("hello"), /meminfo/);

  const battery = parseDumpsysBattery([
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
  assert.equal(battery.percent, 87);
  assert.equal(battery.status, "charging");
  assert.equal(battery.health, "good");
  assert.equal(battery.temperatureC, 29.5);
  assert.equal(battery.usbPowered, true);

  const command = buildPerformanceCommand(["cpu", "battery"]);
  assert.match(command, /===PERF:cpu===/);
  assert.match(command, /dumpsys battery/);
  const split = splitPerformanceOutput("===PERF:cpu===\ncpu 1 2\n===PERF:load===\n0.1 0.2 0.3\n");
  assert.equal(split.cpu, "cpu 1 2");
  assert.equal(split.load, "0.1 0.2 0.3");
  assert.throws(() => buildPerformanceCommand([]), /at least one/);
});

const UI_XML = `<?xml version="1.0" encoding="UTF-8"?>
<hierarchy rotation="0">
<node index="0" text="" resource-id="" class="android.widget.FrameLayout" package="com.example" content-desc="" bounds="[0,0][1080,2400]" clickable="false" enabled="true">
<node index="0" text="Hello &amp; welcome" resource-id="com.example:id/title" class="android.widget.TextView" package="com.example" content-desc="" bounds="[0,100][1080,200]" clickable="false" enabled="true" />
<node index="1" text="Tap me" resource-id="com.example:id/button" class="android.widget.Button" package="com.example" content-desc="Confirm" bounds="[100,300][980,420]" clickable="true" long-clickable="true" enabled="true" focused="true" />
<node index="2" text="" resource-id="com.example:id/secret" class="android.widget.EditText" package="com.example" content-desc="" bounds="[100,500][980,600]" clickable="true" enabled="true" password="true" />
</node>
</hierarchy>`;

test("ui hierarchy parser filters, decodes entities, marks truncation", () => {
  const all = parseUiHierarchy(UI_XML, { onlyClickable: false, onlyWithText: false, searchText: "", maxNodes: 500 });
  assert.equal(all.totalNodes, 4);
  assert.equal(all.nodes[1].text, "Hello & welcome");
  assert.equal(all.nodes[2].depth, 1);
  assert.equal(all.nodes[2].clickable, true);
  assert.equal(all.nodes[3].password, true);
  const clickable = parseUiHierarchy(UI_XML, { onlyClickable: true, onlyWithText: false, searchText: "", maxNodes: 500 });
  assert.equal(clickable.nodes.length, 2);
  const searched = parseUiHierarchy(UI_XML, { onlyClickable: false, onlyWithText: false, searchText: "confirm", maxNodes: 500 });
  assert.equal(searched.nodes.length, 1);
  assert.equal(searched.nodes[0].resourceId, "com.example:id/button");
  const capped = parseUiHierarchy(UI_XML, { onlyClickable: false, onlyWithText: false, searchText: "", maxNodes: 2 });
  assert.equal(capped.nodes.length, 2);
  assert.equal(capped.truncated, true);
  assert.throws(() => parseUiHierarchy("<html></html>", { onlyClickable: false, onlyWithText: false, searchText: "", maxNodes: 10 }), /hierarchy dump/);
  assert.equal(buildUiDumpCommand("/sdcard/window_dump.xml"),
    "uiautomator dump /sdcard/window_dump.xml >/dev/null 2>&1; cat /sdcard/window_dump.xml");
  assert.throws(() => buildUiDumpCommand("/sdcard/x.xml; rm -rf /"), /plain device path/);
});

test("avatar inspection detects every Operit 1 backend from headers", () => {
  const webp = textToBytes("RIFFxxxxWEBPVP8X").concat([10, 0, 0, 0, 0, 0, 0, 0, 0x7f, 0x02, 0x00, 0xdf, 0x01, 0x00]);
  const still = inspectAvatarBytes(webp, "a.webp");
  assert.equal(still.backend, "webp");
  assert.equal(still.animated, false);
  assert.equal(still.width, 640);
  assert.equal(still.height, 480);
  assert.equal(still.rendererAvailable, true);
  const animated = inspectAvatarBytes(textToBytes("RIFFxxxxWEBPVP8XANIM"), "a.webp");
  assert.equal(animated.animated, true);

  const mp4 = inspectAvatarBytes([0, 0, 0, 24].concat(textToBytes("ftypisom")), "a.mp4");
  assert.equal(mp4.backend, "mp4");
  assert.equal(mp4.version, "isom");
  assert.equal(mp4.rendererAvailable, true);

  const glbJson = JSON.stringify({ asset: { version: "2.0", generator: "test" }, meshes: [{}], animations: [{}, {}] });
  const glbBytes = textToBytes("glTF").concat([2, 0, 0, 0, 0, 0, 0, 0])
    .concat([glbJson.length, 0, 0, 0]).concat(textToBytes("JSON")).concat(textToBytes(glbJson));
  const glb = inspectAvatarBytes(glbBytes, "a.glb");
  assert.equal(glb.backend, "glb");
  assert.match(glb.detail, /2 animation/);

  const fbx = inspectAvatarBytes(textToBytes("Kaydara FBX Binary  \0\x1a\0").concat([0xe8, 0x1c, 0, 0]), "a.fbx");
  assert.equal(fbx.backend, "fbx");
  assert.equal(fbx.version, "7400");

  const pmx = inspectAvatarBytes(textToBytes("PMX ").concat([0x00, 0x00, 0xc0, 0x3f, 8, 0, 1, 1, 1, 1, 1, 1]), "a.pmx");
  assert.equal(pmx.backend, "mmd-pmx");
  assert.equal(pmx.version, "1.5");
  assert.equal(inspectAvatarBytes(textToBytes("Pmd\0rest of the model header"), "a.pmd").backend, "mmd-pmd");

  const dragon = inspectAvatarBytes(textToBytes(JSON.stringify({
    version: "5.6", frameRate: 24,
    armature: [{ name: "hero", animation: [{ name: "idle" }, { name: "happy" }] }],
  })), "hero_ske.json");
  assert.equal(dragon.backend, "dragonbones");
  assert.match(dragon.detail, /2 animation/);
  assert.equal(dragon.rendererAvailable, false);

  const gltf = inspectAvatarBytes(textToBytes(JSON.stringify({
    asset: { version: "2.0" }, animations: [{}],
  })), "a.gltf");
  assert.equal(gltf.backend, "gltf");

  const gif = inspectAvatarBytes(textToBytes("GIF89a").concat([0x40, 0x01, 0xc8, 0x00, 0x70, 0, 0, 0, 0, 0]), "a.gif");
  assert.equal(gif.backend, "gif");
  assert.equal(gif.width, 320);
  assert.equal(gif.height, 200);

  const png = inspectAvatarBytes([0x89].concat(textToBytes("PNG\r\n\x1a\n")).concat([0, 0, 0, 13])
    .concat(textToBytes("IHDR")).concat([0, 0, 2, 0, 0, 0, 1, 0]), "a.png");
  assert.equal(png.backend, "png");
  assert.equal(png.width, 512);
  assert.equal(png.height, 256);

  assert.equal(inspectAvatarBytes(textToBytes("hello world, plain text here"), "x.bin").backend, "unknown");
  assert.equal(inspectAvatarBytes([1, 2], "x").backend, "unknown");
});

test("avatar emotion resolution uses map, direct, fallback, then none", () => {
  const available = ["idle", "smile", "wave"];
  assert.equal(resolveAvatarEmotion("happy", { happy: "smile" }, available, ["neutral", "idle"]).resolved, "smile");
  assert.equal(resolveAvatarEmotion("happy", { happy: "smile" }, available, []).source, "map");
  assert.equal(resolveAvatarEmotion("wave", {}, available, []).source, "direct");
  const fallback = resolveAvatarEmotion("angry", {}, available, ["neutral", "idle"]);
  assert.equal(fallback.resolved, "idle");
  assert.equal(fallback.source, "fallback");
  const none = resolveAvatarEmotion("angry", {}, ["smile"], ["neutral"]);
  assert.equal(none.resolved, null);
  assert.equal(none.source, "none");
  assert.deepEqual(none.tried, ["angry", "neutral"]);
  assert.throws(() => resolveAvatarEmotion(" ", {}, available, []), /required/);
});

test("help topics resolve and reject unknown topics", () => {
  assert.equal(helpForTopic("").topic, "overview");
  assert.equal(helpForTopic("SQL").topic, "sql");
  assert.match(helpForTopic("avatar").body, /DragonBones/);
  assert.throws(() => helpForTopic("nope"), /Unknown help topic/);
});

test("new config defaults normalize and clamp", () => {
  const defaults = defaultToolboxConfig();
  assert.equal(defaults.sqliteReadonly, true);
  assert.equal(defaults.sqliteOutputFormat, "json");
  assert.equal(defaults.htmlInlineCss, true);
  assert.equal(defaults.intentUser, "current");
  assert.match(defaults.perfSections, /battery/);
  const normalized = normalizeToolboxConfig({
    sqliteMaxRows: 999999, sqliteOutputFormat: "yaml", toolTestRepeat: 0,
    uiMaxNodes: -5, avatarEmotionFallback: "calm", intentDryRun: true,
  });
  assert.equal(normalized.sqliteMaxRows, 999999); // no upper cap
  assert.equal(normalized.sqliteOutputFormat, "json");
  assert.equal(normalized.toolTestRepeat, 1);
  assert.equal(normalized.uiMaxNodes, 1);
  assert.equal(normalized.avatarEmotionFallback, "calm");
  assert.equal(normalized.intentDryRun, true);
});
