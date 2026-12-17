import type { Pose } from "./sprites.ts";

// Each beat lasts 85 ms unless held. Tail and scarf settle after the head.
type Beat = Pose & { ms?: number };
export const rest: Beat = {};
export const greeting: Beat[] = [
	{ blink: 0.5, bob: 1, ear: 0.3, tail: 0.15 },
	{ blink: 1, bob: 3, ear: 0.8, tail: 0.32, breeze: -0.4, ms: 165 },
	{ blink: 0.3, bob: 1, ear: 0.5, tail: 0.12 },
	{ bob: -2, tilt: 0.05, tail: -0.24, breeze: 0.3, spark: 1 },
	{ bob: -1, tilt: 0.09, tail: -0.38, breeze: 0.6, ms: 150 },
	{ tilt: 0.06, tail: -0.12, ear: 0.45 },
	{ tilt: 0.03, tail: 0.18, ear: 0.1, paw: 0.18 },
	{ tilt: -0.03, tail: 0.35, paw: 0.46, blink: 0.55 },
	{ tilt: -0.06, tail: 0.13, paw: 0.8, happy: true, bob: -1, breeze: 0.45 },
	{ tilt: -0.08, tail: -0.27, paw: 1, wave: 1, happy: true, bob: -2, breeze: 0.9, spark: 1 },
	{ tilt: -0.08, tail: -0.45, paw: 1, wave: 0.58, happy: true, bob: -1, breeze: 1 },
	{ tilt: -0.05, tail: -0.26, paw: 0.96, wave: -0.58, happy: true, breeze: 0.6 },
	{ tilt: -0.04, tail: 0, paw: 0.94, wave: -0.96, happy: true, ear: 0.3 },
	{ tilt: -0.06, tail: 0.25, paw: 1, wave: -0.25, happy: true, bob: -1 },
	{ tilt: -0.08, tail: 0.39, paw: 1, wave: 0.83, happy: true, bob: -2, breeze: 0.4, spark: 1 },
	{ tilt: -0.08, tail: 0.15, paw: 1, wave: 1, happy: true, bob: -1, breeze: 0.72 },
	{ tilt: -0.05, tail: -0.12, paw: 0.88, wave: 0.23, happy: true, breeze: 0.6 },
	{ tilt: -0.03, tail: -0.34, paw: 0.57, happy: true, bob: 1, breeze: 0.3 },
	{ tail: -0.2, paw: 0.24, blink: 0.94, bob: 2, ear: 0.35 },
	{ tail: 0.05, bob: 1, blink: 0.34, ear: 0.2 },
	{ tail: 0.14, bob: -1, spark: -1 },
];
export const pet: Beat[] = [
	{ tilt: 0.04, tail: 0.14 },
	{ tilt: 0.09, blink: 0.5, ear: 0.45, tail: 0.32 },
	{ tilt: 0.12, blink: 1, ear: 0.68, bob: 2, tail: 0.49 },
	{ tilt: 0.06, blink: 1, ear: 0.95, bob: 4, tail: 0.25, breeze: -0.3, ms: 150 },
	{ blink: 0.6, ear: 0.6, bob: 1, tail: -0.1 },
	{ tilt: -0.04, happy: true, bob: -2, tail: -0.46, breeze: 0.68, heart: 0.32 },
	{ tilt: -0.09, happy: true, bob: -2, tail: -0.54, breeze: 1, heart: 0.68 },
	{ tilt: -0.12, happy: true, bob: -1, tail: -0.24, breeze: 0.76, heart: 1, spark: 1 },
	{ tilt: -0.11, happy: true, tail: 0.18, breeze: 0.3, heart: 1.1 },
	{ tilt: -0.07, happy: true, tail: 0.52, breeze: -0.4, heart: 0.92 },
	{ tilt: -0.05, happy: true, tail: 0.65, breeze: -0.4, heart: 0.86 },
	{ tilt: -0.03, happy: true, tail: 0.39, heart: 1 },
	{ happy: true, tail: 0.07, breeze: 0.4, heart: 1.1, ear: 0.38 },
	{ happy: true, tail: -0.27, breeze: 0.7, heart: 1, ear: 0.1 },
	{ happy: true, tail: -0.4, breeze: 0.58, heart: 0.76, bob: 1 },
	{ blink: 1, tail: -0.12, heart: 0.38, bob: 2, ear: 0.36 },
	{ blink: 0.56, tail: 0.16, bob: 1, ear: 0.1 },
	{ tail: 0.18, spark: 1 },
];
export const idle: Beat[] = [
	{ tail: 0.14, breeze: 0.15, ms: 160 },
	{ tail: 0.27, ear: 0.12, bob: -1, breeze: 0.25, ms: 160 },
	{ tail: 0.28, ear: 0.56, bob: -1, blink: 0.6 },
	{ tail: 0.22, ear: 0.35, blink: 1, spark: 1, ms: 120 },
	{ tail: 0.06, blink: 0.4 },
	{ tail: -0.13, breeze: -0.22, ms: 130 },
	{ tail: -0.18, breeze: -0.15, ms: 150 },
];

export function foxMotion(redraw: () => void) {
	let pose = rest,
		first = true,
		automatic = false;
	let playing: Beat[] | undefined;
	let timer: ReturnType<typeof setTimeout> | undefined;
	function wait() {
		if (!automatic) return;
		timer = setTimeout(() => play(first ? greeting : idle), first ? 680 : 6400);
		timer.unref?.();
	}
	function play(clip: Beat[]) {
		clearTimeout(timer);
		first = false;
		playing = clip;
		let i = 0;
		function advance() {
			pose = clip[i++] ?? rest;
			if (pose === rest) {
				playing = undefined;
				timer = undefined;
				wait();
			} else timer = setTimeout(advance, pose.ms ?? 85);
			redraw();
		}
		advance();
	}
	function stop() {
		clearTimeout(timer);
		automatic = false;
		playing = undefined;
		pose = rest;
	}
	return {
		get pose() {
			return pose;
		},
		auto(on: boolean) {
			if (automatic === on) return;
			if (!on) return stop();
			automatic = true;
			if (!playing) wait();
		},
		click() {
			if (playing !== pet) play(pet);
		},
		stop,
	};
}
