/** AI Providers Hub has no settings screen by design: every option, including API keys, is exposed through get/update_ai_providers_settings tools. Keys are never returned. */
export function registerToolPkg(): boolean {
  return true;
}
