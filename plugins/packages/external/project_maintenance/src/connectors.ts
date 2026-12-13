import { PACKAGE } from "./dependencies/connector_hub/api.js";

/** Reads the loaded registry instead of probing an absent optional provider through IPC. */
export async function connectorIssue(): Promise<string | null> {
  const plugins: unknown = JSON.parse(await Tools.SoftwareSettings.exec(["--json", "plugin", "list"]));
  if (!Array.isArray(plugins) || !plugins.every(plugin => plugin !== null && typeof plugin === "object" &&
      typeof plugin.name === "string" && typeof plugin.enabled === "boolean")) throw Error("The app returned an invalid plugin list");
  const connector = plugins.find(plugin => plugin.name === PACKAGE);
  if (!connector) return "Install and enable External Connectors first.";
  if (!connector.enabled) return "Enable External Connectors first.";
  return null;
}
