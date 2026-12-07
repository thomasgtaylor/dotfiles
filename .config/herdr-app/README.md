# Herdr App

Install and start the Herdr desktop app on macOS once so it sets up `herdr-app` and `hc`. Install `jq`, Node.js for the usage widget, and ripgrep for file and project search. The configured font is FiraCode Nerd Font Mono.

From the dotfiles checkout, restore the desktop configuration and select Power Tools in the running app.

```sh
bash .config/herdr-app/install.sh
herdr-app do layout.switch --name herdr-powertools
```

The installer downloads [Power Tools](https://github.com/stefanoginella/herdr-powertools) at the pinned revision and applies `powertools.patch`. It installs checksum-verified releases of [GitView](https://github.com/ChmaraX/herdr-gitview) and [Herdr Automations](https://github.com/DnzzL/herdr-automations), then copies the layout, shortcuts, and settings to `~/.config/herdr-app` or `HERDR_APP_HOME`.

The Power Tools Spaces sidebar uses `gh` on the checkout's machine to refresh PR icons about every 30 seconds while Herdr is visible. It uses the branch's GitHub `origin` and the machine's existing `gh` login. Hover over the icon to see the PR number and status.

On an existing machine, the copy replaces the managed settings, layout, and mods with the versions in dotfiles. Herdr stores open spaces, history, and layout state locally. Automations schedules and run history are local too. To run scheduled jobs, configure them in the Automations panel and start its scheduler there.

Claude's limit bar uses the local Claude Code statusline cache at `~/.claude/statusline/.usage-cache.json`. Codex's limit bar reads local Codex session logs. [Power Tools usage notes](https://github.com/stefanoginella/herdr-powertools/blob/c2f56b4b7f3f50f8c847cc31ec705238d22fda75/docs/usage.md)
