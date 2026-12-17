# Credits and redistribution

Pi Skin's own code and fox sprites are released under the [MIT license](LICENSE). The following source distributions are modified locally. Their original copyright and license notices remain in their respective directories.

| Included code | Imported release | What changed |
| --- | --- | --- |
| [pi-open-tui](https://github.com/OldSuns/pi-open-tui) | [0.4.10 · MIT](open-tui/LICENSE) | Clickable model controls, footer, shared settings |
| [pi-tidy](https://github.com/Andy8647/pi-tidy) | [0.14.2 · MIT](tidy/LICENSE) | Message actions, alignment, settings integration |
| [pi-better-render](https://github.com/JeffeyChou/pi-better-render) | [0.6.0 · MIT](render/LICENSE) | Themed tables, formula reload and [copy fixes](https://github.com/JeffeyChou/pi-better-render/pull/17), display-only hooks |

[Pi](https://github.com/earendil-works/pi) provides the host, terminal UI and bookmark example. [cc-skin-pro](https://github.com/linxuan-sys/cc-skin-pro) inspired the home screen and transcript features. No external portrait or wallpaper is included.

The lockfiles install separate dependencies. The pinned pi-better-render package supplies its MathJax bundle and font data (see vendor/README.md and vendor/LICENSE in that package, Apache-2.0). The renderer uses @resvg/resvg-js (MPL-2.0). OpenTUI uses diff (BSD-3-Clause). Keep the distributed licenses with their packages. Optional Noto Sans fonts are provided under the SIL Open Font License.
