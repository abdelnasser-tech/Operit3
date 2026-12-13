# General Floating Window Example

After enabling the plugin, open "Floating Window Example" in the toolbox and query capability first. On Android, click to request permission, authorize in system settings, return to the app, then create the desktop pet.

"Pet" updates the same real-time UI session state. "Move right" updates window coordinates. Hiding and showing again should keep the count. "Close" inside the window demonstrates self-close. It can be recreated from the control panel. The example does not use registerDesktopWidget.

For interface documentation, see `plugins/docs/FLOATING_WINDOWS.md`. Compilation uses the repository-managed TypeScript compiler and this directory's tsconfig.json, and packaging follows the standard ToolPkg flow.
