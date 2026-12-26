# Pi Skin

[简体中文](README.zh-CN.md) · [Setup](#install) · [Changelog](CHANGELOG.md) · [MIT](LICENSE)

A customizable home screen and reading tools for the [Pi coding agent](https://github.com/earendil-works/pi). Start typing to open a new conversation, jump back into a project, or click the fox.

![Pi Skin running in Kitty with the pixel fox, five home actions and a clickable model bar](docs/home.png)

## What changes

- **Home** — Pick four shortcuts above the fixed Exit button, adjust the logo and spacing, or bring your own portrait. The fox falls back to terminal characters without graphics support.
- **Conversations** — Pin messages and search across branches of the current session. Copy the original LaTeX from rendered equations. Zoom and pan local images without leaving Pi.
- **Controls** — Change the provider, model and thinking level from the footer. Choose English or Simplified Chinese for the custom panels, then place them in the center, below the artwork or to its right.

<details>
<summary>See the settings panel and the fox in motion</summary>

![Settings open beside the home menu](docs/settings.png)

![Animated pixel fox with a purple scarf](docs/fox-preview.gif)

</details>

## Install

Tested on **Linux with Pi 1.10.0, 1.11.0 or 1.12.0 and Node.js 26**. Check `pi --version` first. Setup also needs npm, Git, Bash, GNU tar, coreutils and flock. Kitty with a Nerd Font gives the full image and icon experience.

Close Pi, then run these commands in a directory where you keep source checkouts.

```sh
git clone https://github.com/Asanilo/pi-skin.git
cd pi-skin
npm run setup
```

Restart Pi and open **Settings** or type `/skin-settings`. Keep the clone for upgrades. To try the suite in a separate profile, replace the last command with `npm run setup -- --agent-dir "$HOME/.pi-demo/agent"` and launch `pi --agent-dir "$HOME/.pi-demo/agent"`. Use that same directory flag on every maintenance command.

Setup tests the committed code, installs a runtime copy under `~/.pi/agent/local/pi-skin` and backs up affected settings under `local/.pi-skin-setup-*`. It enables fullscreen, the pi-slate theme and a compact startup. It replaces global npm entries for pi-open-tui, pi-tidy and pi-better-render with the bundled suite. Check project, Git and manually loaded extensions for duplicates first. A skin created by setup starts in English with the fox. Existing preferences are kept.

Setup and deploy build three small Pi entry points. Node loads each prebuilt module by a content-based filename. The installer verifies command registration in an isolated offline profile before activation. Use `/reload` to load a new build, or restart Pi after changing dependencies. Development checkouts still load TypeScript directly.

## Try it

| Action | How |
| --- | --- |
| Find a conversation | Choose Resume. Ctrl+A changes the directory scope. Use Pi's native `/resume` for renaming or deletion. |
| Check for updates | Open Extensions → Official or Packages. Check (Enter) looks for updates. Select one available package and click Update (U) to install it. Follow the restart or reload hint after updating. |
| Read release notes | In Extensions, ● marks unread notes and ↑ counts available updates. Choose Official or a package, then click What's New or press L. Reading temporarily hides the portrait to make room for wider text. Scroll with the wheel, use ← → for other versions and Esc to return. `/changelog` still opens Pi’s full history. |
| Keep an answer | Click the pin on a message or use `/bookmark`. Open `/bookmarks` to search, edit or remove labels. |
| Read an image | Click a thumbnail or run `/images`. Scroll to zoom, press 0 to fit, 1 for actual size, Esc to close. |
| Tune the layout | Open Settings → Home & appearance. Switch the panel layout, color source, portrait and shortcuts. |
| Customize the signature | Merge `"signatures": ["Ready when you are.", "One idea at a time."]` into `~/.pi/agent/pi-skin.json`, reload and click the signature to cycle. |

## Update or remove

Run from the clean clone with Pi closed. Each command accepts `-- --dry-run`. Restart Pi after changes.

| Command | Effect |
| --- | --- |
| `git pull --ff-only && npm run deploy` | Test the current commit and swap the runtime copy. Previous versions stay in `local/.pi-skin-backups/`. |
| `npm run rollback` | Switch to the most recent backup, preserving the current code as another backup. |
| `npm run remove-skin` | Undo setup, restore replaced package entries and keep later preferences, artwork, sessions and backups. The removed copy goes to `local/.pi-skin-removed-*`. |

Official runs `pi update --self` for every profile sharing that installation. Packages lists configured packages and loaded standalone extensions, including hooks without commands. Pi Skin, OpenTUI and Tidy share one row. Scroll or press ↑/↓ to see the rest. Native npm and Git entries use `pi update --extension <source>` for the selected unpinned package.

With the [pi-extensions manager](https://github.com/Asanilo/pi-extensions#readme), Check also compares managed files with the collection and tests patches against newer upstream sources. ↑ marks an installable release. Select a row with ! to see what needs attention. Update applies one reviewed target and backs it up. Restart Pi afterwards. Standalone local files with no manager stay read-only. Find extension commands in Extensions → Commands or Settings → Advanced → Extensions.

Deploy and rollback leave configuration alone. Manually registered checkouts have no setup receipt. Remove their three package paths manually and restore the previous theme and OpenTUI header. Pi's `pi update --extensions` still handles other npm and Git extensions. Use `npm run upstream -- --diff` to compare the three bundled baselines with npm without applying changes.

## Data and compatibility

Previews are local. Assistant Markdown images are limited to the working directory, Downloads, Pictures and supported Pi clipboard files. Remote links and plain assistant paths stay text. Previewing adds no image data to session files. Pi may still store actual attachments and tool results. Bookmark labels use Pi's session tree.

For CJK text in equations the renderer can fetch checksum-verified Noto fonts from jsDelivr. Set `PI_BETTER_RENDER_FONT_DOWNLOAD=0` to disable it. Set `PI_BETTER_RENDER_TEX=off` to disable the external TeX fallback. Automatic Mermaid installation requires `PI_BETTER_RENDER_MERMAID_INSTALL=1`. Keep local configuration backups private.

Some hooks depend on Pi internals. Setup checks the exact Pi version. On an untested Pi version, enhanced rendering, message hooks, update routing and wheel filtering are disabled until compatibility is verified.

[Development guide](AGENTS.md) · [Terminal checks](docs/interaction.md) · [Source credits and licenses](THIRD_PARTY.md)
