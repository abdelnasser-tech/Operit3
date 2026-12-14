"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = screen;
/**
 * Operit 3's own visible internal browser.
 * A real embedded WebView page you can see and drive: address bar,
 * back/forward/reload, persistent cookies/storage (sign-in survives).
 *
 * v0.1.3 layout follows Operit 1's WebSessionBrowserScreen pattern:
 * a single-line weighted URL field (Operit 1 WebSessionTopUrlBar:
 * BasicTextField singleLine + maxLines=1, weight(1f)), a one-line
 * truncated status row, and the native WebView sitting directly in
 * the Column's weighted slot (Operit 1: AndroidView fillMaxSize()
 * inside Box(Modifier.weight(1f))) with a background behind it.
 * Earlier versions nested the WebView in an extra Box and let the
 * address/status text wrap unlimited, which ballooned the chrome
 * and starved/blacked the surface.
 *
 * v0.1.2 hardening kept: the host JS runtime / WebView renderer can
 * be disposed while this page is alive ("Bad state: JavaScript
 * runtime was destroyed"). Every controller and IPC call is guarded,
 * and a dead renderer triggers a remount with a fresh key instead of
 * leaving a black surface with stale metadata.
 *
 * v0.1.4 agent bridge: on load this page registers its UI context
 * with main; agent tools (navigate/back/snapshot/click/type/evaluate)
 * are routed back here and executed on the live WebView controller
 * in-process — no OS accessibility tapping inside our own WebView.
 */
function screen(ctx) {
    const [sessionKey, setSessionKey] = ctx.useState("vb-session-key", 0);
    const [urlText, setUrlText] = ctx.useState("vb-url-text", "https://gemini.google.com/app");
    const [title, setTitle] = ctx.useState("vb-title", "");
    const [loading, setLoading] = ctx.useState("vb-loading", false);
    const [currentUrl, setCurrentUrl] = ctx.useState("vb-current-url", "https://gemini.google.com/app");
    const [canBack, setCanBack] = ctx.useState("vb-can-back", false);
    const [canFwd, setCanFwd] = ctx.useState("vb-can-fwd", false);
    const [webErr, setWebErr] = ctx.useState("vb-web-err", "");
    const [dialog, setDialog] = ctx.useState("vb-dialog", null);
    const controller = ctx.createWebViewController("visible-browser-" + sessionKey);
    const live = ctx.useRef("vb-live", { urlText: "https://gemini.google.com/app", currentUrl: "https://gemini.google.com/app", sessionKey: 0, handlerRegistered: false, unregister: null });
    live.current.urlText = urlText;
    live.current.currentUrl = currentUrl;
    live.current.sessionKey = sessionKey;

    /** Runs a host call; a destroyed runtime must never kill the page. */
    async function safe(fn) {
        try {
            return await fn();
        } catch (e) {
            return { __error: String(e) };
        }
    }

    /** Remounts a fresh WebView/renderer (new key) and reloads the current URL. */
    async function remount(reason) {
        setWebErr("Session restarted (" + (reason || "renderer gone") + "). Reloading…");
        const next = live.current.sessionKey + 1;
        setSessionKey(next);
        setTitle("");
        setLoading(true);
        setCanBack(false);
        setCanFwd(false);
    }

        /** Snapshot with stable refs: WeakMap identity per element,
         * never renumbered, stale refs fail loudly. Password and
         * one-time-code values are never included. */
    const SNAPSHOT_SCRIPT = "(function(){"
        + "var store=window.__operitSnapshotRefs||(window.__operitSnapshotRefs={map:new WeakMap(),next:1,byRef:{}});"
        + "for(var k in store.byRef){if(!store.byRef[k].isConnected)delete store.byRef[k];}"
        + "function refFor(el){var r=store.map.get(el);if(!r){r='e'+store.next++;store.map.set(el,r);}store.byRef[r]=el;return r;}"
        + "var els=document.querySelectorAll('a,button,input,textarea,select,[role=button],[role=textbox],[contenteditable=true],[tabindex]');"
        + "var out=[];var truncated=false;"
        + "for(var i=0;i<els.length;i++){var el=els[i];if(out.length>=120){truncated=true;break;}"
        + "var r=el.getBoundingClientRect();if(r.width<=0||r.height<=0)continue;"
        + "var st=getComputedStyle(el);if(st.visibility==='hidden'||st.display==='none')continue;"
        + "var type=(el.getAttribute('type')||'').toLowerCase();"
        + "var auto=(el.getAttribute('autocomplete')||'').toLowerCase();"
        + "var sensitive=type==='password'||auto.indexOf('password')>=0||auto==='one-time-code'||auto.indexOf('cc-')===0;"
        + "var label=(el.getAttribute('aria-label')||el.innerText||(sensitive?'':el.value)||el.placeholder||'').replace(/\\s+/g,' ').trim().slice(0,80);"
        + "var entry={ref:refFor(el),tag:el.tagName.toLowerCase(),role:el.getAttribute('role')||'',label:label,"
        + "x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2),w:Math.round(r.width),h:Math.round(r.height)};"
        + "if(el.href)entry.href=String(el.href).slice(0,300);"
        + "if(type)entry.type=type;"
        + "if(!sensitive&&el.value)entry.value=String(el.value).slice(0,120);"
        + "if(el.disabled)entry.disabled=true;if(el.checked)entry.checked=true;"
        + "out.push(entry);}"
        + "var body=(document.body?document.body.innerText:'')||'';var lower=body.toLowerCase();"
        + "var captcha=!!document.querySelector('iframe[src*=recaptcha],iframe[src*=hcaptcha],iframe[src*=turnstile],.g-recaptcha,.h-captcha,[data-sitekey]')||lower.indexOf('verify you are human')>=0;"
        + "return JSON.stringify({url:location.href,title:document.title,count:out.length,truncated:truncated,"
        + "challenge:captcha?'captcha_or_bot_check':'',elements:out});"
        + "})()";
    const RESOLVE_REF = function (ref) {
        return "(function(){var store=window.__operitSnapshotRefs;"
            + "var el=store&&store.byRef[" + JSON.stringify(ref) + "];"
            + "return el&&el.isConnected?el:null;})()";
    };

    /** Executes one agent command on the live WebView. Errors return {ok:false}. */
    async function runCommand(cmd) {
        const action = (cmd && cmd.action) || "";
        try {
            if (action === "navigate") {
                let u = String(cmd.url || "").trim();
                if (!u) return { ok: false, error: "url required" };
                if (!/^https?:\/\//i.test(u)) u = "https://" + u;
                setCurrentUrl(u);
                live.current.currentUrl = u;
                await safe(() => ToolPkg.ipc.call("visible_browser.set_url", { url: u }));
                const r = await safe(() => controller.loadUrl(u));
                if (r && r.__error) { await remount(r.__error); return { ok: false, error: r.__error }; }
                if (r && r.dialog) { setDialog(r.dialog); return { ok: true, url: u, dialog: r.dialog }; }
                return { ok: true, url: u };
            }
            if (action === "back") {
                const r = await safe(() => controller.goBack());
                if (r && r.__error) { await remount(r.__error); return { ok: false, error: r.__error }; }
                return { ok: true };
            }
            if (action === "forward") {
                const r = await safe(() => controller.goForward());
                if (r && r.__error) { await remount(r.__error); return { ok: false, error: r.__error }; }
                return { ok: true };
            }
            if (action === "reload") {
                const r = await safe(() => controller.reload());
                if (r && r.__error) { await remount(r.__error); return { ok: false, error: r.__error }; }
                return { ok: true };
            }
            if (action === "snapshot") {
                const r = await safe(() => controller.evaluateJavascript(SNAPSHOT_SCRIPT));
                if (r && r.__error) return { ok: false, error: r.__error };
                let parsed = r;
                if (typeof r === "string") { try { parsed = JSON.parse(r); } catch (e) { parsed = { raw: r }; } }
                return { ok: true, snapshot: parsed };
            }
            if (action === "click") {
                const ref = String(cmd.ref || "");
                if (!ref || !/^[A-Za-z0-9_-]+$/.test(ref)) return { ok: false, error: "valid ref required (run snapshot first)" };
                const script = "(function(){var el=" + RESOLVE_REF(ref) + ";if(!el)return JSON.stringify({error:'stale ref: take a new snapshot'});"
                    + "if(el.disabled||el.getAttribute('aria-disabled')==='true')return JSON.stringify({error:'element is disabled'});"
                    + "el.scrollIntoView({block:'center'});el.focus();el.click();"
                    + "return JSON.stringify({clicked:true,tag:el.tagName});})()";
                const r = await safe(() => controller.evaluateJavascript(script));
                if (r && r.__error) return { ok: false, error: r.__error };
                let parsed = r;
                if (typeof r === "string") { try { parsed = JSON.parse(r); } catch (e) { parsed = { raw: r }; } }
                if (parsed && parsed.error) return { ok: false, error: parsed.error };
                if (parsed && parsed.dialog) { setDialog(parsed.dialog); return { ok: true, dialog: parsed.dialog, result: null }; }
                return { ok: true, result: parsed };
            }
            if (action === "type") {
                const ref = String(cmd.ref || "");
                if (!ref || !/^[A-Za-z0-9_-]+$/.test(ref)) return { ok: false, error: "valid ref required (run snapshot first)" };
                const text = cmd.text == null ? "" : String(cmd.text);
                const script = "(function(){var el=" + RESOLVE_REF(ref) + ";if(!el)return JSON.stringify({error:'stale ref: take a new snapshot'});"
                    + "if(el.disabled||el.readOnly)return JSON.stringify({error:'element is not editable'});"
                    + "el.scrollIntoView({block:'center'});el.focus();"
                    + "var want=" + JSON.stringify(text) + ";var got=null;"
                    + "if(el.isContentEditable){document.execCommand('selectAll',false,null);document.execCommand('insertText',false,want);got=el.innerText;}"
                    + "else if(el.tagName==='SELECT'){el.value=want;got=el.value;if(got!==want)return JSON.stringify({error:'no option with value '+want});}"
                    + "else if(el.tagName==='INPUT'||el.tagName==='TEXTAREA'){var proto=el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;"
                    + "try{var setter=Object.getOwnPropertyDescriptor(proto,'value').set;setter.call(el,want);}catch(e){el.value=want;}got=el.value;}"
                    + "else return JSON.stringify({error:'element is not editable: '+el.tagName});"
                    + "el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));"
                    + "if(got!==want&&String(got||'').trim()!==want.trim())return JSON.stringify({error:'type did not take effect',got:String(got||'').slice(0,80)});"
                    + "return JSON.stringify({typed:true,len:want.length});})()";
                const r = await safe(() => controller.evaluateJavascript(script));
                if (r && r.__error) return { ok: false, error: r.__error };
                let parsed = r;
                if (typeof r === "string") { try { parsed = JSON.parse(r); } catch (e) { parsed = { raw: r }; } }
                if (parsed && parsed.error) return { ok: false, error: parsed.error };
                if (parsed && parsed.dialog) { setDialog(parsed.dialog); return { ok: true, dialog: parsed.dialog, result: null }; }
                return { ok: true, result: parsed };
            }
            if (action === "evaluate") {
                const script = String(cmd.script || "");
                if (!script) return { ok: false, error: "script required" };
                const r = await safe(() => controller.evaluateJavascript(script));
                if (r && r.__error) return { ok: false, error: r.__error };
                if (r && r.dialog) {
                    // The script is blocked on this dialog in the page.
                    // Report it so the agent answers with
                    // dialog_accept or dialog_dismiss instead of
                    // waiting on a human.
                    setDialog(r.dialog);
                    return { ok: true, dialog: r.dialog, result: null };
                }
                return { ok: true, result: r };
            }
            if (action === "wait_for") {
                const timeoutMs = Math.min(Math.max(Number(cmd.timeoutMs || 10000), 100), 60000);
                const deadline = Date.now() + timeoutMs;
                const text = cmd.text ? String(cmd.text) : "";
                const textGone = cmd.textGone ? String(cmd.textGone) : "";
                const selector = cmd.selector ? String(cmd.selector) : "";
                const urlContains = cmd.urlContains ? String(cmd.urlContains) : "";
                if (!text && !textGone && !selector && !urlContains) {
                    const waitMs = Math.min(Math.max(Number(cmd.timeMs || 0), 0), 30000);
                    await new Promise(function (resolve) { setTimeout(resolve, waitMs); });
                    return { ok: true };
                }
                while (Date.now() < deadline) {
                    const probe = "(function(){var body=(document.body?document.body.innerText:'')||'';"
                        + "return JSON.stringify({url:location.href,"
                        + "text:" + JSON.stringify(text) + "?body.indexOf(" + JSON.stringify(text) + ")>=0:true,"
                        + "gone:" + JSON.stringify(textGone) + "?body.indexOf(" + JSON.stringify(textGone) + ")<0:true,"
                        + "selector:" + JSON.stringify(selector) + "?!!document.querySelector(" + JSON.stringify(selector) + "):true});})()";
                    const r = await safe(() => controller.evaluateJavascript(probe));
                    if (r && r.__error) return { ok: false, error: r.__error };
                    let parsed = r;
                    if (typeof r === "string") { try { parsed = JSON.parse(r); } catch (e) { parsed = {}; } }
                    const urlOk = !urlContains || String(parsed.url || "").indexOf(urlContains) >= 0;
                    if (parsed.text && parsed.gone && parsed.selector && urlOk) {
                        return { ok: true, url: parsed.url };
                    }
                    await new Promise(function (resolve) { setTimeout(resolve, 150); });
                }
                return { ok: false, error: "wait_for timed out waiting for " + (text || textGone || selector || urlContains) };
            }
            if (action === "scroll") {
                const x = Number(cmd.x || 0);
                const y = Number(cmd.y == null ? 600 : cmd.y);
                const r = await safe(() => controller.evaluateJavascript(
                    "window.scrollBy(" + x + "," + y + ");JSON.stringify({x:window.scrollX,y:window.scrollY})"));
                if (r && r.__error) return { ok: false, error: r.__error };
                return { ok: true, result: r };
            }
            if (action === "extract") {
                const cap = Math.min(Math.max(Number(cmd.maxChars || 20000), 1000), 100000);
                const script = "JSON.stringify((function(){var text=(document.body?document.body.innerText:'')||'';"
                    + "var links=Array.from(document.querySelectorAll('a[href]')).slice(0,200).map(function(a){"
                    + "return {text:String(a.innerText||'').trim().replace(/\\s+/g,' ').slice(0,120),href:a.href};});"
                    + "return {url:location.href,title:document.title,text:text.slice(0," + cap + "),"
                    + "textChars:text.length,truncated:text.length>" + cap + ",links:links};})())";
                const r = await safe(() => controller.evaluateJavascript(script));
                if (r && r.__error) return { ok: false, error: r.__error };
                let parsed = r;
                if (typeof r === "string") { try { parsed = JSON.parse(r); } catch (e) { parsed = { raw: r }; } }
                return { ok: true, result: parsed };
            }
            if (action === "dialog_accept" || action === "dialog_dismiss" || action === "dialog_get" || action === "dialog") {
                // Queue-bypassing host commands: they answer while an
                // evaluate or click call is blocked on this dialog.
                const r = action === "dialog_accept"
                    ? await safe(() => controller.dialogAccept(cmd.text != null ? cmd.text : cmd.promptText))
                    : action === "dialog_dismiss"
                        ? await safe(() => controller.dialogDismiss())
                        : await safe(() => controller.getDialog());
                if (r && r.__error) return { ok: false, error: r.__error };
                const pending = (r && r.dialog) || null;
                setDialog(pending);
                return { ok: true, dialog: pending };
            }
            return { ok: false, error: "unknown action: " + action };
        } catch (e) {
            return { ok: false, error: String(e) };
        }
    }

    // Register the agent-command handler exactly once per screen instance
    // (Office-plugin pattern: keep the unregister handle). Re-registering
    // on every recomposition stacked handlers and broke command routing.
    // Always dispatch through the latest render's runCommand so a
    // renderer-gone remount's new controller receives agent commands,
    // not the disposed first session.
    live.current.runCommand = runCommand;
    if (!live.current.handlerRegistered) {
        live.current.handlerRegistered = true;
        try {
            live.current.unregister = ToolPkg.ipc.on("visible_browser.command", async (cmd) => { return live.current.runCommand(cmd || {}); });
        } catch (e) {}
    }

    async function initialize() {
        // (Re)register this UI instance so main can route agent commands here.
        // The command handler itself is registered once in the screen body
        // below (Office-plugin pattern) — registering inside initialize()
        // stacked a duplicate handler on every onLoad/recomposition.
        await safe(() => ToolPkg.ipc.call("visible_browser.registry", { kind: "register" }));
        const res = await safe(() => ToolPkg.ipc.call("visible_browser.get_url"));
        if (res && res.url) {
            setUrlText(String(res.url));
            setCurrentUrl(String(res.url));
            live.current.urlText = String(res.url);
            live.current.currentUrl = String(res.url);
        }
    }

    async function go() {
        let u = (live.current.urlText || "").trim();
        if (!u) return;
        if (!/^https?:\/\//i.test(u)) u = "https://" + u;
        setCurrentUrl(u);
        live.current.currentUrl = u;
        await safe(() => ToolPkg.ipc.call("visible_browser.set_url", { url: u }));
        const r = await safe(() => controller.loadUrl(u));
        if (r && r.__error) await remount(r.__error);
    }

    async function back() {
        const r = await safe(() => controller.goBack());
        if (r && r.__error) await remount(r.__error);
    }
    async function fwd() {
        const r = await safe(() => controller.goForward());
        if (r && r.__error) await remount(r.__error);
    }
    async function reload() {
        const r = await safe(() => controller.reload());
        if (r && r.__error) await remount(r.__error);
    }

    async function onStateChanged(state) {
        if (!state) return;
        if (state.url) {
            setCurrentUrl(String(state.url));
            setUrlText(String(state.url));
            live.current.urlText = String(state.url);
            live.current.currentUrl = String(state.url);
            await safe(() => ToolPkg.ipc.call("visible_browser.set_url", { url: String(state.url) }));
        }
        if (state.title != null) setTitle(String(state.title));
        setLoading(!!state.loading);
        setCanBack(!!state.canGoBack);
        setCanFwd(!!state.canGoForward);
        if (!state.loading) setWebErr("");
        await safe(() => ToolPkg.ipc.call("visible_browser.set_state", {
            url: state.url ? String(state.url) : undefined,
            title: state.title != null ? String(state.title) : undefined,
            loading: !!state.loading,
            canGoBack: !!state.canGoBack,
        }));
    }

    async function onLifecycleEvent(event) {
        if (!event) return;
        if (event.type === "RenderProcessGone" || event.type === "renderProcessGone" || event.type === "Disposed" || event.type === "disposed") {
            await remount(event.type.toLowerCase().indexOf("render") >= 0 ? "renderer crashed" : "view disposed");
        }
    }

    // Android WebView appends "; wv" to its UA; Google sign-in rejects it
    // (disallowed_useragent). Strip it so the sign-in flow can proceed.
    const cleanUserAgent = "Mozilla/5.0 (Linux; Android 14; SM-S938U) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
    const webview = ctx.UI.WebView({
        key: "visible-browser-" + sessionKey,
        controller: controller,
        fillMaxSize: true,
        fillMaxWidth: true,
        fillMaxHeight: true,
        userAgent: cleanUserAgent,
        url: currentUrl,
        javaScriptEnabled: true,
        domStorageEnabled: true,
        databaseEnabled: true,
        javaScriptCanOpenWindowsAutomatically: true,
        supportZoom: true,
        builtInZoomControls: true,
        useWideViewPort: true,
        loadWithOverviewMode: true,
        mixedContentMode: "compatibilityMode",
        acceptThirdPartyCookies: true,
        onStateChanged: onStateChanged,
        onLifecycleEvent: onLifecycleEvent,
        onShouldOverrideUrlLoading: function (request) {
            return { action: "allow" };
        },
    });

    const statusText = dialog
        ? "Dialog waiting (" + dialog.type + "): " + dialog.message + " - answer with dialog_accept or dialog_dismiss, or tap OK or Cancel"
        : webErr ? webErr : (title ? title + "  ·  " : "") + (loading ? "Loading…" : currentUrl);

    // Themed chrome, v0.2.1. Colors are real host theme tokens from
    // ctx.theme, never hardcoded hex, so AMOLED Red stays pure black
    // with red accents and every other theme follows too. The
    // provider footer makes a screenshot prove which package owns
    // this screen.
    const colors = (ctx.theme && ctx.theme.colorScheme) || {};
    const chromeBackground = colors.themeBackground || "themeBackground";
    return ctx.UI.Column({ fillMaxSize: true, background: chromeBackground }, [
        ctx.UI.Row({ fillMaxWidth: true, padding: 6, background: chromeBackground }, [
            ctx.UI.IconButton({ icon: "ArrowBack", enabled: canBack, onClick: back }),
            ctx.UI.IconButton({ icon: "ArrowForward", enabled: canFwd, onClick: fwd }),
            ctx.UI.IconButton({ icon: loading ? "Close" : "Refresh", onClick: reload }),
            ctx.UI.TextField({
                weight: 1,
                fillMaxWidth: true,
                value: urlText,
                onValueChange: function (v) { setUrlText(v); },
                onSubmitted: go,
                imeAction: "go",
                singleLine: true,
                maxLines: 1,
                minLines: 1,
                placeholder: "Search or type a URL",
                decoration: { filled: true, fillColor: colors.surface || "surface", borderColor: colors.outlineVariant || "outlineVariant", focusedBorderColor: colors.primary || "primary" },
            }),
            ctx.UI.Button({ text: "Go", onClick: go, containerColor: colors.primary || "primary", contentColor: colors.onPrimary || "onPrimary" }),
        ]),
        ctx.UI.Row({ fillMaxWidth: true, padding: { start: 10, end: 10, bottom: 4 }, background: chromeBackground }, [
            ctx.UI.Text({ text: statusText, fontSize: 12, weight: 1, maxLines: 1, overflow: "ellipsis", color: "onSurfaceVariant" }),
        ]),
        ctx.UI.Box({ weight: 1, fillMaxWidth: true, background: chromeBackground, onLoad: initialize }, [webview]),
        ctx.UI.Row({ fillMaxWidth: true, padding: { start: 10, end: 10, top: 4, bottom: 6 }, background: chromeBackground }, [
            ctx.UI.Text({ text: "Visible Browser v0.2.1 · com.operit.visible_browser · themed", fontSize: 11, weight: 1, maxLines: 1, overflow: "ellipsis", color: "primary" }),
        ]),
    ]);
}