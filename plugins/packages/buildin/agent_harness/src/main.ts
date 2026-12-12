/** Agent Harness has no settings screen by design: every option is exposed through get/update_agent_harness_settings tools, so nothing is hidden and no dead toggle ships. */
export function registerToolPkg(): boolean {
  return true;
}
