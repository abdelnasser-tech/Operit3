"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.registerToolPkg = registerToolPkg;
/** Agent Harness has no settings screen by design: every option is exposed through get/update_agent_harness_settings tools, so nothing is hidden and no dead toggle ships. */
function registerToolPkg() {
    return true;
}
