# Working on Pi Skin

Use Node 26 on Linux. From the root run `npm ci --include=dev`, `npm ci --prefix open-tui` and `npm run check`. The root .npmrc omits development packages by default. Tests use temporary agent directories. Never deploy into a real Pi profile to run a test.

- Start at `index.ts`. Pi loads the root, `open-tui/` and `tidy/` as separate packages. The root owns `render/`. Keep one active renderer and one header.
- `src/home/` owns header lifecycle, layouts, panel data and the fox. Keep hit regions derived from rendered cells. `src/ui/` contains shared controls.
- `src/settings/config.ts` owns pi-skin.json updates. Preserve unknown keys. Use `tr` for both languages. OpenTUI and Tidy keep their own settings.
- `src/messages/` owns transcript actions. `src/images/` separates sources, previews and the viewer. Keep display changes out of model content and session data.
- `src/theme/` resolves colors. Check `src/integrations/`, message hooks and `render/src/pi/patch.ts` on Pi upgrades. Verify the Pi version guard and all peer pins together.
- Keep vendor changes small. Check [credits](THIRD_PARTY.md), compare published versions with `npm run upstream -- --diff` and drop patches once upstream covers them. Update both lockfiles as applicable.
- See [interaction checks](docs/interaction.md) for terminal changes. Run `bash test/install.sh` from a clean commit for installer changes. Keep screenshots synthetic, exclude profiles, private artwork and session files, and update both READMEs for user-facing changes.
