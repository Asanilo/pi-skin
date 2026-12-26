# Changelog

## Unreleased

- List standalone hooks and local packages in Extensions, group the Skin suite, and support individual updates from the optional pi-extensions manager.

- Support Pi 1.12.0 and keep compatibility checks for both previous releases.
- Prebuild the three extensions during setup and deploy. Verify them in an offline Pi process before activation and use content-based filenames for reloads.

- Speed up release notes with a wider reading area, cached pages and a smaller portrait preview when returning to the menu.
- Read Pi and package release notes in Extensions. Unread dots survive a restart and clear individually when opened.

- Add separate Check and Update actions inside Extensions. Install one npm or Git package at a time. Exit is the fifth home action and protects unsent drafts.
- Support Pi 1.11.0 alongside 1.10.0, including plain file completions, clickable Markdown file links and the host's Show link URLs setting.
- Adopt [Better Render 0.6.1](https://github.com/JeffeyChou/pi-better-render/pull/17) for formula copying with Tidy. Selections with missing or reordered cells keep their original text, and unknown images keep all their rows. Clicking a formula still opens the image viewer.

## 0.1.0

First public release for Pi 1.10.0 on Linux.

- Choose an animated pixel fox, character art or your own portrait. Arrange four shortcuts and tune the logo and palette.
- Switch models from the footer. Browse sessions, skills, commands and settings in English or Simplified Chinese.
- Bookmark messages, preview local images and copy rendered formulas as source.
- Install a tested snapshot, check upstream releases, switch back to the previous build or remove the suite.
