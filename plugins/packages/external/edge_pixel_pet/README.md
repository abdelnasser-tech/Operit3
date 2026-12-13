# Pixel Desktop Pet Device Configurator

Distributed with Core in "Built-in More Packages" and **not imported or enabled by default**. It uses the existing ToolPkg runtime and `Tools.device(nodeId).Edge.execute` and does not execute JS on Edge. For the protocol, see `plugins/docs/edge-scene.md`. The original is stored in this package's `resources/demo.esp`. The generator, source code, and compiled CommonJS ship in the same package.

## Single-package build (from the repository root)

```powershell
python -X utf8 plugins/packages/external/edge_pixel_pet/generate_assets.py
node edge/boards/esp32/editor/node_modules/typescript/bin/tsc -p plugins/packages/external/edge_pixel_pet/tsconfig.json
python -X utf8 -c "from pathlib import Path; from plugins.tools.sync_plugin_packages import _pack_toolpkg_folder; root=Path.cwd(); _pack_toolpkg_folder(root, root/'plugins/packages/external/edge_pixel_pet', root/'core/crates/runtime/application/assets/plugins/external/edge_pixel_pet.toolpkg')"
```

The existing `sync_plugin_packages.py --source external --no-hot-reload` flow can also be used. The single-package method does not repackage other built-in plugins.

In Core's "Built-in More Packages", import and explicitly enable `com.operit.edge_pixel_pet`, or use the CLI:

```text
core package more
core package load com.operit.edge_pixel_pet
core plugin enable com.operit.edge_pixel_pet
```

The same `.toolpkg` can still be imported independently for testing or market distribution. Set `EDGE_SCENE_NODE_ID` to an authorized Edge ID, or explicitly pass `node_id` for other tools.

- `edge_pixel_pet:inspect`: queries the device's native display capability.
- `edge_pixel_pet:apply_configuration`: uploads and validates resources and saves the desktop pet display configuration to the device.
- `edge_pixel_pet:clear_configuration`: clears the saved configuration and restores the system interface.

This package is installed on a phone or another host that can run ToolPkg and serves only as a configuration editor. The device handles rendering, tap hit testing, and actions, and can keep running after the configuration package exits, is disabled, or is uninstalled. There is no keepalive, remote tap callback, or host-managed interaction state.
