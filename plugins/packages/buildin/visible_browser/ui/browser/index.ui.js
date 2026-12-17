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
 * in-process , no OS accessibility tapping inside our own WebView.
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
    const live = ctx.useRef("vb-live", { urlText: "https://gemini.google.com/app", currentUrl: "https://gemini.google.com/app", sessionKey: 0, handlerRegistered: false, unregister: null, desktopMode: false, userAgent: null, userAgentScope: "system", clientHintsApplied: false });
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

    // One UA policy with the built-in browser and visit-web:
    // BrowserUserAgentPolicy fallback strings, kept in step by
    // hand because this page cannot import Dart. The host derives
    // matching client hints metadata from the exact string set
    // here, so navigator.userAgentData agrees with the header.
    // The old string named one specific device model; the generic
    // model is the policy fallback everywhere else.
    const MOBILE_USER_AGENT = "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
    const DESKTOP_USER_AGENT = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
    if (!live.current.userAgent) live.current.userAgent = MOBILE_USER_AGENT;

    function uaStatus() {
        return {
            desktopMode: !!live.current.desktopMode,
            desktopLayoutWidth: 1280,
            userAgent: live.current.userAgent,
            userAgentScope: live.current.userAgentScope,
            clientHintsApplied: !!live.current.clientHintsApplied,
        };
    }

    async function applyViewportMeta() {
        const content = live.current.desktopMode
            ? "width=1280, initial-scale=1.0"
            : "width=device-width, initial-scale=1.0";
        const script = "(function(){var v=document.querySelector('meta[name=\"viewport\"]');"
            + "if(!v){v=document.createElement('meta');v.setAttribute('name','viewport');"
            + "if(document.head)document.head.appendChild(v);}"
            + "v.setAttribute('content'," + JSON.stringify(content) + ");})()";
        await safe(() => controller.evaluateJavascript(script));
    }

    /** Sets the UA through the host, which also sets matching
     * client hints. Reports state to main for browser_status and,
     * at global scope, stores the preference for reapply when the
     * page registers again. Global means this visible browser
     * only, not built-in browser tabs. */
    async function applyUserAgent(userAgent, scope, reload) {
        if (typeof controller.setUserAgent !== "function") {
            return { ok: false, error: "setUserAgent is not supported by this host build; update Operit 3" };
        }
        const r = await safe(() => controller.setUserAgent(userAgent));
        if (r && r.__error) return { ok: false, error: r.__error };
        let parsed = r;
        if (typeof r === "string") {
            try { parsed = JSON.parse(r); } catch (e) { parsed = {}; }
        }
        live.current.userAgent = userAgent;
        live.current.userAgentScope = scope;
        live.current.clientHintsApplied = !!(parsed && parsed.clientHintsApplied);
        await applyViewportMeta();
        const state = Object.assign({}, uaStatus());
        if (scope === "global") {
            state.uaPreference = {
                desktopMode: !!live.current.desktopMode,
                userAgent: userAgent,
            };
        }
        await safe(() => ToolPkg.ipc.call("visible_browser.set_state", state));
        const shouldReload = reload !== false;
        if (shouldReload) {
            const rr = await safe(() => controller.reload());
            if (rr && rr.__error) return { ok: false, error: rr.__error };
        }
        return {
            ok: true,
            result: Object.assign(
                { success: true, scope: scope, reloaded: shouldReload },
                uaStatus(),
                { clientHints: (parsed && parsed.clientHints) || null }
            ),
        };
    }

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
                const networkIdle = cmd.networkIdle === true;
                if (!text && !textGone && !selector && !urlContains && !networkIdle) {
                    const waitMs = Math.min(Math.max(Number(cmd.timeMs || 0), 0), 30000);
                    await new Promise(function (resolve) { setTimeout(resolve, waitMs); });
                    return { ok: true };
                }
                let lastResourceCount = -1;
                let lastResourceChange = Date.now();
                while (Date.now() < deadline) {
                    const probe = "(function(){var body=(document.body?document.body.innerText:'')||'';"
                        + "return JSON.stringify({url:location.href,readyState:document.readyState,"
                        + "resources:performance.getEntriesByType('resource').length,"
                        + "text:" + JSON.stringify(text) + "?body.indexOf(" + JSON.stringify(text) + ")>=0:true,"
                        + "gone:" + JSON.stringify(textGone) + "?body.indexOf(" + JSON.stringify(textGone) + ")<0:true,"
                        + "selector:" + JSON.stringify(selector) + "?!!document.querySelector(" + JSON.stringify(selector) + "):true});})()";
                    const r = await safe(() => controller.evaluateJavascript(probe));
                    if (r && r.__error) return { ok: false, error: r.__error };
                    let parsed = r;
                    if (typeof r === "string") { try { parsed = JSON.parse(r); } catch (e) { parsed = {}; } }
                    const urlOk = !urlContains || String(parsed.url || "").indexOf(urlContains) >= 0;
                    if (parsed.resources !== lastResourceCount) {
                        lastResourceCount = parsed.resources;
                        lastResourceChange = Date.now();
                    }
                    const idleOk = !networkIdle ||
                        (parsed.readyState !== "loading" && Date.now() - lastResourceChange >= 500);
                    if (parsed.text && parsed.gone && parsed.selector && urlOk && idleOk) {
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
            if (action === "find") {
                const text = cmd.text ? String(cmd.text) : "";
                const selector = cmd.selector ? String(cmd.selector) : "";
                if (!text && !selector) return { ok: false, error: "find requires text or selector" };
                const cfg = JSON.stringify({
                    text: text || null,
                    selector: selector || null,
                    maxResults: Math.min(Math.max(Number(cmd.maxResults || 20), 1), 100),
                    scrollToFirst: cmd.scrollToFirst === true,
                    caseSensitive: cmd.caseSensitive === true
                });
                const script = "(function(){var cfg=" + cfg + ";var matches=[];var total=0;var first=null;"
                    + "if(cfg.selector){var els=document.querySelectorAll(cfg.selector);total=els.length;"
                    + "els.forEach(function(el,index){if(index===0)first=el;"
                    + "if(matches.length<cfg.maxResults){var r=el.getBoundingClientRect();"
                    + "matches.push({index:index,tag:el.tagName.toLowerCase(),"
                    + "text:String(el.innerText||el.textContent||'').trim().replace(/\\s+/g,' ').slice(0,200),"
                    + "href:el.href||null,visible:r.width>0&&r.height>0});}});}"
                    + "else{var needle=cfg.caseSensitive?cfg.text:cfg.text.toLowerCase();"
                    + "var walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);var node;"
                    + "while((node=walker.nextNode())){var raw=node.nodeValue||'';"
                    + "var hay=cfg.caseSensitive?raw:raw.toLowerCase();var at=hay.indexOf(needle);"
                    + "while(at!==-1){total+=1;var parent=node.parentElement;"
                    + "if(!first&&parent)first=parent;"
                    + "if(matches.length<cfg.maxResults){var start=Math.max(0,at-60);"
                    + "matches.push({index:total-1,tag:parent?parent.tagName.toLowerCase():null,"
                    + "snippet:raw.slice(start,at+cfg.text.length+60).replace(/\\s+/g,' ').trim()});}"
                    + "at=hay.indexOf(needle,at+Math.max(needle.length,1));}}}"
                    + "var scrolled=false;"
                    + "if(cfg.scrollToFirst&&first){first.scrollIntoView({block:'center'});scrolled=true;}"
                    + "return JSON.stringify({url:location.href,title:document.title,total:total,"
                    + "returned:matches.length,scrolledToFirst:scrolled,matches:matches});})()";
                const r = await safe(() => controller.evaluateJavascript(script));
                if (r && r.__error) return { ok: false, error: r.__error };
                let parsed = r;
                if (typeof r === "string") { try { parsed = JSON.parse(r); } catch (e) { parsed = { raw: r }; } }
                return { ok: true, result: parsed };
            }
            if (action === "storage") {
                const cfg = JSON.stringify({
                    action: String(cmd.storageAction || ""),
                    key: cmd.key || null,
                    value: cmd.value == null ? null : String(cmd.value),
                    days: typeof cmd.days === "number" ? cmd.days : null,
                    path: cmd.path || "/",
                    data: cmd.data || null
                });
                const script = "(function(){var cfg=" + cfg + ";"
                    + "function readCookies(){var out={};document.cookie.split(';').forEach(function(part){"
                    + "var t=part.trim();if(!t)return;var eq=t.indexOf('=');"
                    + "if(eq===-1){out[t]='';return;}out[t.slice(0,eq)]=decodeURIComponent(t.slice(eq+1));});return out;}"
                    + "function readStore(store){var out={};for(var i=0;i<store.length;i++){var k=store.key(i);out[k]=store.getItem(k);}return out;}"
                    + "function needKey(){if(!cfg.key)throw new Error('storage action '+cfg.action+' requires key');}"
                    + "switch(cfg.action){"
                    + "case 'get_cookies':return JSON.stringify({url:location.href,cookies:readCookies(),httpOnlyReadable:false});"
                    + "case 'set_cookie':needKey();var c=cfg.key+'='+encodeURIComponent(cfg.value||'')+'; path='+cfg.path;"
                    + "if(cfg.days!==null)c+='; max-age='+Math.round(cfg.days*86400);document.cookie=c;"
                    + "return JSON.stringify({set:cfg.key,cookies:readCookies()});"
                    + "case 'delete_cookie':needKey();document.cookie=cfg.key+'=; path='+cfg.path+'; max-age=0';"
                    + "return JSON.stringify({deleted:cfg.key,cookies:readCookies()});"
                    + "case 'list_local':return JSON.stringify({keys:Object.keys(readStore(localStorage))});"
                    + "case 'get_local':needKey();return JSON.stringify({key:cfg.key,value:localStorage.getItem(cfg.key)});"
                    + "case 'set_local':needKey();localStorage.setItem(cfg.key,cfg.value||'');return JSON.stringify({set:cfg.key});"
                    + "case 'remove_local':needKey();localStorage.removeItem(cfg.key);return JSON.stringify({removed:cfg.key});"
                    + "case 'clear_local':localStorage.clear();return JSON.stringify({cleared:'local'});"
                    + "case 'list_session':return JSON.stringify({keys:Object.keys(readStore(sessionStorage))});"
                    + "case 'get_session':needKey();return JSON.stringify({key:cfg.key,value:sessionStorage.getItem(cfg.key)});"
                    + "case 'set_session':needKey();sessionStorage.setItem(cfg.key,cfg.value||'');return JSON.stringify({set:cfg.key});"
                    + "case 'remove_session':needKey();sessionStorage.removeItem(cfg.key);return JSON.stringify({removed:cfg.key});"
                    + "case 'clear_session':sessionStorage.clear();return JSON.stringify({cleared:'session'});"
                    + "case 'export_session':return JSON.stringify({origin:location.origin,exportedAt:new Date().toISOString(),"
                    + "cookies:readCookies(),localStorage:readStore(localStorage),sessionStorage:readStore(sessionStorage),"
                    + "limits:'HttpOnly cookies are not included because page script cannot read them.'});"
                    + "case 'import_session':if(!cfg.data)throw new Error('storage import_session requires data');"
                    + "var parsed=JSON.parse(cfg.data);var counts={cookies:0,localStorage:0,sessionStorage:0};"
                    + "Object.keys(parsed.cookies||{}).forEach(function(k){document.cookie=k+'='+encodeURIComponent(parsed.cookies[k])+'; path=/';counts.cookies+=1;});"
                    + "Object.keys(parsed.localStorage||{}).forEach(function(k){localStorage.setItem(k,parsed.localStorage[k]);counts.localStorage+=1;});"
                    + "Object.keys(parsed.sessionStorage||{}).forEach(function(k){sessionStorage.setItem(k,parsed.sessionStorage[k]);counts.sessionStorage+=1;});"
                    + "return JSON.stringify({imported:counts,origin:location.origin});"
                    + "default:throw new Error('unknown storage action: '+cfg.action);}})()";
                const r = await safe(() => controller.evaluateJavascript(script));
                if (r && r.__error) return { ok: false, error: r.__error };
                let parsed = r;
                if (typeof r === "string") { try { parsed = JSON.parse(r); } catch (e) { parsed = { raw: r }; } }
                return { ok: true, result: parsed };
            }
            if (action === "console_messages") {
                if (typeof controller.getConsoleMessages !== "function") {
                    return { ok: false, error: "console capture is not supported by this host build; update Operit 3" };
                }
                const r = await safe(() => controller.getConsoleMessages(cmd.level || undefined));
                if (r && r.__error) return { ok: false, error: r.__error };
                let parsed = r;
                if (typeof r === "string") { try { parsed = JSON.parse(r); } catch (e) { parsed = { raw: r }; } }
                return { ok: true, result: parsed };
            }
            if (action === "network_requests") {
                if (typeof controller.getNetworkRequests !== "function") {
                    return { ok: false, error: "network capture is not supported by this host build; update Operit 3" };
                }
                const r = await safe(() => controller.getNetworkRequests(cmd.includeStatic === true));
                if (r && r.__error) return { ok: false, error: r.__error };
                let parsed = r;
                if (typeof r === "string") { try { parsed = JSON.parse(r); } catch (e) { parsed = { raw: r }; } }
                return { ok: true, result: parsed };
            }
            if (action === "screenshot") {
                if (typeof controller.captureScreenshot !== "function") {
                    return { ok: false, error: "screenshot is not supported by this host build; update Operit 3" };
                }
                const options = {
                    type: cmd.type || "png",
                    quality: typeof cmd.quality === "number" ? cmd.quality : 92,
                    ref: cmd.ref || null,
                    selector: cmd.selector || null,
                    fullPage: cmd.fullPage === true,
                };
                const r = await safe(() => controller.captureScreenshot(options));
                if (r && r.__error) return { ok: false, error: r.__error };
                let shot = r;
                if (typeof r === "string") {
                    try { shot = JSON.parse(r); } catch (e) { shot = { screenshot: r }; }
                }
                const dataUri = shot && typeof shot.screenshot === "string" ? shot.screenshot : "";
                if (dataUri.indexOf("data:image/png;base64,") !== 0 &&
                    dataUri.indexOf("data:image/jpeg;base64,") !== 0) {
                    return { ok: false, error: "screenshot did not return image data" };
                }
                return { ok: true, result: { screenshot: shot, url: live.current.currentUrl } };
            }
            if (action === "desktop_mode") {
                const modeAction = cmd.modeAction;
                if (modeAction === "status") {
                    return { ok: true, result: Object.assign({ success: true, action: "status" }, uaStatus()) };
                }
                if (modeAction !== "enable" && modeAction !== "disable") {
                    return { ok: false, error: "browser_desktop_mode action must be enable, disable, or status, got: " + modeAction };
                }
                live.current.desktopMode = modeAction === "enable";
                return applyUserAgent(
                    live.current.desktopMode ? DESKTOP_USER_AGENT : MOBILE_USER_AGENT,
                    cmd.scope === "global" ? "global" : "tab",
                    cmd.reload
                );
            }
            if (action === "set_user_agent") {
                const modeAction = cmd.modeAction;
                if (modeAction === "status") {
                    return { ok: true, result: Object.assign({ success: true, action: "status" }, uaStatus()) };
                }
                const scope = cmd.scope === "global" ? "global" : "tab";
                if (modeAction === "set") {
                    return applyUserAgent(String(cmd.userAgent || ""), scope, cmd.reload);
                }
                if (modeAction === "preset") {
                    if (cmd.preset === "desktop") {
                        live.current.desktopMode = true;
                        return applyUserAgent(DESKTOP_USER_AGENT, scope, cmd.reload);
                    }
                    if (cmd.preset === "mobile") {
                        live.current.desktopMode = false;
                        return applyUserAgent(MOBILE_USER_AGENT, scope, cmd.reload);
                    }
                    if (cmd.preset === "system") {
                        live.current.desktopMode = false;
                        return applyUserAgent(MOBILE_USER_AGENT, scope, cmd.reload);
                    }
                    return { ok: false, error: "browser_set_user_agent preset must be desktop, mobile, or system, got: " + cmd.preset };
                }
                if (modeAction === "clear") {
                    live.current.desktopMode = false;
                    return applyUserAgent(MOBILE_USER_AGENT, scope, cmd.reload);
                }
                return { ok: false, error: "browser_set_user_agent action must be set, preset, clear, or status, got: " + modeAction };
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
        // below (Office-plugin pattern) , registering inside initialize()
        // stacked a duplicate handler on every onLoad/recomposition.
        await safe(() => ToolPkg.ipc.call("visible_browser.registry", { kind: "register" }));
        const stored = await safe(() => ToolPkg.ipc.call("visible_browser.get_state"));
        const preference = stored && stored.state && stored.state.uaPreference;
        if (preference && preference.userAgent) {
            live.current.desktopMode = !!preference.desktopMode;
            await applyUserAgent(String(preference.userAgent), "global", true);
        }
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
    // (disallowed_useragent). The policy fallback mobile UA has no
    // WebView marker, so the sign-in flow can proceed. Agent UA
    // changes go through controller.setUserAgent, which also sets
    // matching client hints host-side.
    const cleanUserAgent = MOBILE_USER_AGENT;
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

    // Themed chrome, v0.2.6. Colors are real host theme tokens from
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
            ctx.UI.Text({ text: "Visible Browser v0.2.6 · com.operit.visible_browser · themed", fontSize: 11, weight: 1, maxLines: 1, overflow: "ellipsis", color: "primary" }),
        ]),
    ]);
}