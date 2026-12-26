# Interaction checks

Run these in a disposable profile on Pi 1.10.0, 1.11.0 and 1.12.0. Use a wide fullscreen Kitty window, then resize to around 60 × 24. The tests in `test/` exercise the underlying hit regions, state transitions and output widths.

| Area | Exercise | Expected result |
| --- | --- | --- |
| Home | Hover Resume, open Skills, then click Settings | Hover clears on leave. One click switches panels. Closing returns focus to the draft. |
| Layout | Toggle side, below and centered layouts. Resize while adjusting the logo | The menu remains reachable. Re-expanding restores saved gaps. Esc cancels the preview. |
| Settings | Open Tidy via Advanced, cancel, then run /tidy directly | Esc returns to Advanced in the first case and the editor in the second. |
| Footer | Switch providers and thinking levels, cancel, then apply | No model change on cancel. Apply commits one valid choice. No new background on hover. |
| Transcript | Pin a short right-aligned CJK message, edit its label and remove it | The corner stays intact. Copy excludes frame and pin. Labels belong to the session. |
| Math | Render aligned equations, reload twice and copy | Glyph positions remain stable. Copy returns the source once. |
| Images | Open a local Markdown image, zoom, drag, then click outside | Frame fits the image. Closing does not click through. Remote URLs stay text. |
| Terminal | Repeat wheel reversal in Kitty and Herdr App | A single notch changes zoom by a small step. No jump at reversal. |
| Fallback | Disable terminal images, open a narrow home and type | The fox falls back to characters. The editor remains usable. |

For an offline stress check run `python3 scripts/session-smoke.py` after installing development dependencies. This Linux-only script opens separate temporary Pi processes with 1,000 generated messages, reloads, sends scroll input and verifies typing. It reports time to the last message, time to the reload notice and process RSS after interaction. It measures neither GPU use nor the terminal emulator. Run it outside an active Pi process.
