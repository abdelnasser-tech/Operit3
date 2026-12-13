"use strict";
/**
 * Chat Export ToolPkg main entry (com.operit.chat_export v1.1.0).
 *
 * Built in and English only, with no Characters dependency. Upgrades
 * the device-only v1.0.0 in place: same package id, same export_core
 * subpackage, same IPC names (export.get_chats, export.get_messages,
 * export.do_export, export.batch_export, export.get_history), same
 * route, same toolbox entry id and order, same default output
 * directory, so importing the old .toolpkg over this, or this over
 * the old install, replaces one package instead of duplicating it
 * and existing exported files are untouched.
 */
const engine = require("./packages/export_engine.js");
const screen = require("./ui/export_screen/index.ui.js");

const ROUTE = "toolpkg:com.operit.chat_export:ui:chat_export_screen";
exports.ROUTE = ROUTE;

// Same history contract as v1.0.0: newest first, capped at 50 in
// memory, export.get_history returns the newest 20.
let exportHistory = [];
let currentExport = null;

function remember(record) {
    exportHistory.unshift(record);
    if (exportHistory.length > 50) exportHistory = exportHistory.slice(0, 50);
    currentExport = record;
}

ToolPkg.ipc.on("export.get_chats", async function (payload) {
    try {
        const result = await Tools.Chat.listChats({
            limit: (payload && payload.limit) || 200,
            sort_by: (payload && payload.sort_by) || "updatedAt",
            sort_order: (payload && payload.sort_order) || "desc",
        });
        const chats = result && result.chats ? result.chats : [];
        return { success: true, chats: chats, total: chats.length };
    } catch (e) {
        return { success: false, error: (e && e.message) || String(e) };
    }
});

ToolPkg.ipc.on("export.get_messages", async function (payload) {
    try {
        const result = await Tools.Chat.getMessages(payload.chat_id, {
            order: payload.order || "asc",
            limit: payload.limit || 100,
        });
        const messages = result && result.messages ? result.messages : [];
        return { success: true, messages: messages, count: messages.length };
    } catch (e) {
        return { success: false, error: (e && e.message) || String(e) };
    }
});

ToolPkg.ipc.on("export.do_export", async function (payload) {
    try {
        const record = await engine.exportOneChat({
            chat_id: payload.chat_id,
            format: payload.format || "md",
            output_dir: payload.output_dir || engine.DEFAULT_OUTPUT_DIR,
            // v1.0.0 single export default was 2000 messages here,
            // while the export_chat tool defaulted to 1000. Both kept.
            message_limit: payload.message_limit || 2000,
            strip_reasoning: payload.strip_reasoning === true,
        });
        remember(record);
        return { success: true, record: record };
    } catch (e) {
        return { success: false, error: (e && e.message) || String(e) };
    }
});

ToolPkg.ipc.on("export.batch_export", async function (payload) {
    try {
        const result = await engine.exportManyChats({
            chat_ids: payload.chat_ids || [],
            format: payload.format || "md",
            output_dir: payload.output_dir || engine.DEFAULT_OUTPUT_DIR,
            message_limit: payload.message_limit || 500,
            strip_reasoning: payload.strip_reasoning === true,
        });
        // v1.0.0 batch exports never reached the history tab. Record
        // them in export order; remember() unshifts, so the last
        // exported chat ends up newest first.
        result.exported_chats.forEach(remember);
        return {
            success: true,
            results: result.exported_chats,
            errors: result.error_details,
            total: result.total_chats,
            succeeded: result.exported,
            failed: result.failed,
        };
    } catch (e) {
        return { success: false, error: (e && e.message) || String(e) };
    }
});

ToolPkg.ipc.on("export.get_history", async function () {
    return { success: true, history: exportHistory.slice(0, 20), current: currentExport };
});

function registerToolPkg() {
    const title = { default: "Chat Export", en: "Chat Export" };
    ToolPkg.registerUiRoute({
        id: "chat_export_screen",
        route: ROUTE,
        runtime: "compose_dsl",
        screen: screen.default,
        title: title,
    });
    ToolPkg.registerNavigationEntry({
        id: "chat_export_toolbox",
        route: ROUTE,
        surface: "toolbox",
        title: title,
        icon: "Download",
        order: 50,
    });
    ToolPkg.registerNavigationEntry({
        id: "chat_export_sidebar",
        route: ROUTE,
        surface: "main_sidebar_plugins",
        title: title,
        icon: "Download",
        order: 50,
    });
    return true;
}

exports.registerToolPkg = registerToolPkg;
