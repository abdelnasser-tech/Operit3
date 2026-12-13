# Local Maintenance Demo

This experiment demonstrates how to bind an independent Git repository to an Operit chat so feedback in the chat forms tickets handled by background agents. First prepare Git, Node.js, a usable model configuration, and a **clean dedicated test repository with an initial commit** on the execution node. The execution node must stay online. The current experiment provides no offline device wake-up and is not system-level repository isolation.

## Install plugins

Build the plugins from the Operit2 repository root (the repository's existing TypeScript build dependencies need to be installed first):

```sh
node plugins/packages/external/subagents/scripts/pack.mjs
node plugins/packages/external/project_maintenance/scripts/build.mjs
```

Using the Operit identity and space you want to host tickets, import and enable the subagents and project maintenance plugins. The commands below use the CLI's currently configured identity. If the GUI uses a different identity or space, tickets do not automatically appear in that GUI.

```sh
apps/cli/target/debug/operit2 cli plugin import plugins/packages/external/subagents/dist/subagents.toolpkg
apps/cli/target/debug/operit2 cli plugin enable com.operit.subagents
apps/cli/target/debug/operit2 cli plugin import plugins/packages/external/project_maintenance/dist/project_maintenance.toolpkg
apps/cli/target/debug/operit2 cli plugin enable com.operit.project_maintenance
```

If subagents belongs to an app built-in package, load it from the plugin list as the host prompts instead of overwriting the built-in package. Whether a plugin is usable can be checked with `cli plugin list`. The sidebar entry is called "Maintenance Control Center". First use also needs a usable model, tool permissions, and an execution node configured for the parent chat. Do not put API keys in commands, the repository, or tickets.

## Bind and submit

1. Create or select a chat dedicated to feedback. First use the app's built-in workspace feature to bind the dedicated Git repository to that chat. Then in "Maintenance Control Center, Channel Connection", select that chat and enable collection, without entering the repository path again.
2. Describe the problem in the chat, split across several messages if you like. For example: "The score seems wrong", "I clicked once but it added two points", "It should add only one point each time". After messages persist, the system usually waits about 12 seconds of quiet, then aggregates and starts diagnosis. Continuous chatting triggers one aggregation at about 60 seconds.
3. Open "Maintenance Control Center" to view tickets, diagnosis, and acceptance records. You can also ask about progress in the original chat. To submit one complete feedback directly, choose "Submit feedback" in the panel.
4. Check the test repository's `git status` and `git log`, and the independent Git verification result in the ticket. With no remote configured, successful delivery creates only a local commit and there is no PR.

Tickets for the same repository queue. A ticket with insufficient information can be supplemented on the detail page. A ticket with unknown or interrupted state must first have its agent, workspace, and remote result checked. Do not assume it ended safely. This demo does not merge code automatically.

QQ and WeChat integration needs the corresponding external Bot installed and the account configured, with maintenance enabled from the Bot conversation automatically discovered by Maintenance Control Center, reusing the corresponding app chat's workspace. For specific configuration and known notification, attachment, and recovery limits, see the README in the same directory. Real accounts, mobile devices, and real remote PRs need separate verification.
