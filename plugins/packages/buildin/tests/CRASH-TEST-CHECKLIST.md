# Crash test checklist, always crash test everything

Rule Dec 13, 2026: no ship with a known crash. Every build crash tests:
screen, button, toggle, sheet, dialog, drawer, browser, plugin, floating,
keyboard, scroll capture, scheduler, trigger, webhook, root, AI-to-AI,
Chat Export, settings search, model picker, workspace, tool permissions,
notification Exit.

Inputs per surface: negative bounds, empty, huge, rotate, app-switch,
swipe-kill, reboot simulation, rapid double tap, back during load,
offline, permission denied, process dead.

Device list after install: long screenshot every screen incl About,
AI-to-AI, Scheduler, Browser, Settings; rotate each; keyboard
app-switch; schedule swipe-kill fire; notification Exit; root unlimited;
AI-to-AI no env; Chat Export single and batch; workspace save;
tool permissions bulk; model picker search; settings search.
