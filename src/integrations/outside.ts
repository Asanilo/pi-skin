import { compatible } from "./pi.ts";
import { TuiAltScreen, type OverlayHandle } from "@earendil-works/pi-tui";

// Pi 1.10 sends clicks outside a focused overlay straight to the transcript.
// Consume a complete outside gesture so the click cannot also activate a pin.
export function catchOutside(handle: OverlayHandle, close: () => void, terminal: unknown) {
	const proto = TuiAltScreen.prototype as any;
	const original = proto.handleMouseEvent;
	if (!compatible || typeof original !== "function") return;
	let outside = false,
		inside = false;
	function mouse(this: any, raw: { button: number; x: number; y: number; release: boolean }) {
		const b = this.terminal === terminal && handle.isFocused() && handle.getBounds();
		if (b) {
			const hit = raw.x >= b.col && raw.x < b.col + b.width && raw.y >= b.row && raw.y < b.row + b.height;
			if (!raw.release && raw.button === 0) {
				outside = !hit;
				inside = hit;
			}
			if (outside) {
				if (raw.release) {
					outside = false;
					if (!hit) close();
				}
				return;
			}
			if (!hit && !inside && !raw.release) return;
			if (raw.release) inside = false;
		}
		return original.call(this, raw);
	}
	proto.handleMouseEvent = mouse;
	return () => {
		if (proto.handleMouseEvent === mouse) proto.handleMouseEvent = original;
	};
}
