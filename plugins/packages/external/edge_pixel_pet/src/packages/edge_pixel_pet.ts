/* METADATA
{
    "api_version": "2.0.0",
  "name": "edge_pixel_pet",
  "display_name": "Pixel desktop pet device configurator",
  "description": "Read device capabilities, upload resources and save display configuration; display and taps are handled locally on the device.",
  "enabledByDefault": true,
  "env": [
    {
      "name": "EDGE_SCENE_NODE_ID",
      "description": "Target node ID in the device space",
      "required": false
    }
  ],
  "tools": [
    {
      "name": "inspect",
      "description": "Read device protocol, display and resource capabilities",
      "parameters": [
        {
          "name": "node_id",
          "description": "Target device ID; defaults to the environment variable",
          "type": "string",
          "required": false
        }
      ]
    },
    {
      "name": "apply_configuration",
      "description": "Upload desktop pet resources and save the display configuration to the device",
      "parameters": [
        {
          "name": "node_id",
          "description": "Target device ID; defaults to the environment variable",
          "type": "string",
          "required": false
        }
      ]
    },
    {
      "name": "clear_configuration",
      "description": "Clear device display configuration and restore the system interface",
      "parameters": [
        {
          "name": "node_id",
          "description": "Target device ID; defaults to the environment variable",
          "type": "string",
          "required": false
        }
      ]
    }
  ]
}
*/// The package only exposes configuration commands; runtime state stays on Edge.
function invoke(operation: string, params: {
    node_id?: string;
} = {}): Promise<any> {
    return ToolPkg.ipc.call('edge.pet', { operation, params });
}
export function inspect(params: {
    node_id?: string;
} = {}): Promise<any> { return invoke('inspect', params); }
export function apply_configuration(params: {
    node_id?: string;
} = {}): Promise<any> { return invoke('apply_configuration', params); }
export function clear_configuration(params: {
    node_id?: string;
} = {}): Promise<any> { return invoke('clear_configuration', params); }
