// The original scarf sprite samples the 104×84 drawing at 48×38 pixels.
const ink = {
	snow: "fffaf1",
	light: "fff0df",
	white: "f4f4ff",
	ice: "e4e8ff",
	blue: "cbd2f6",
	shade: "acb5df",
	rose: "ffccd1",
	pink: "efa5bd",
	ear: "d881a5",
	eye: "392f49",
	violet: "9571c7",
	plum: "6e519f",
	lilac: "ba98e7",
	silk: "e2c6ff",
	gold: "ffd794",
	star: "fff0bf",
	heart: "ff8fac",
	ruby: "e36c98",
};
export const colors = ["", ...Object.values(ink)];
type Ink = keyof typeof ink;
const index = Object.fromEntries(Object.keys(ink).map((key, i) => [key, i + 1])) as Record<Ink, number>;
export const W = 48, H = 38;

export type Pose = {
	bob?: number;
	tilt?: number;
	ear?: number;
	tail?: number;
	breeze?: number;
	blink?: number;
	happy?: boolean;
	paw?: number;
	wave?: number;
	heart?: number;
	spark?: number;
};

export function drawScarf(p: Pose = {}, width = W, height = H) {
	const grid = Array.from({ length: height }, () => new Uint8Array(width));
	const sx = width / 104,
		sy = height / 84;
	const { bob = 0, tilt = 0, ear = 0, tail = 0, breeze = 0, blink = 0, happy = false, paw = 0, wave = 0, heart = 0, spark = 0 } = p;
	// Scan convert each silhouette at the target resolution, sampling cell centres.
	let map = (x: number, y: number) => [x, y];
	function poly(color: Ink, ...xy: number[]) {
		const points: number[][] = [];
		let low = height,
			high = 0;
		for (let i = 0; i < xy.length; i += 2) {
			const [x, y] = map(xy[i], xy[i + 1]);
			points.push([x * sx, y * sy]);
			low = Math.min(low, y * sy);
			high = Math.max(high, y * sy);
		}
		for (let row = Math.max(0, Math.ceil(low - 0.5)); row < height && row + 0.5 < high; row++) {
			const y = row + 0.5,
				cut: number[] = [];
			let [a, b] = points[points.length - 1];
			for (const [x1, y1] of points) {
				if (b <= y !== y1 <= y) cut.push(a + ((x1 - a) * (y - b)) / (y1 - b));
				a = x1;
				b = y1;
			}
			cut.sort((a, b) => a - b);
			for (let n = 0; n + 1 < cut.length; n += 2) {
				const l = Math.max(0, Math.ceil(cut[n] - 0.5)),
					r = Math.min(width, Math.ceil(cut[n + 1] - 0.5));
				if (r > l) grid[row].fill(index[color], l, r);
			}
		}
	}
	function box(c: Ink, x: number, y: number, w: number, h: number) {
		poly(c, x, y, x + w, y, x + w, y + h, x, y + h);
	}
	function glint(x: number, y: number, r: number) {
		if (r < 1) return;
		const a = 1.2;
		box("gold", x - a, y - r, 2 * a, 2 * r);
		box("gold", x - r, y - a, 2 * r, 2 * a);
		if (r >= 4) box("star", x - 1.5, y - 1.5, 3, 3);
	}
	glint(5, 20, ear > 0.4 ? 1.4 : 3 + spark);
	if (!heart) glint(79, 9, 4 - spark);
	glint(42, 8, 1 + spark);
	glint(12, 65, 1.2 - spark);
	glint(94, 66, 1 + spark);
	// The tip travels farther than the anchored root. The white blaze follows the curl.
	map = (x, y) => {
		const reach = Math.max(0, (68 - y) / 42);
		return [x + tail * reach * 9, y + tail * (x - 65) * 0.31];
	};
	poly("shade", 52, 70, 54, 56, 71, 45, 74, 36, 82, 28, 89, 26, 88, 31, 94, 34, 98, 41, 99, 50, 97, 56, 100, 55, 96, 62, 89, 67, 90, 69, 82, 72, 68, 74);
	poly("blue", 54, 64, 58, 55, 69, 47, 73, 38, 80, 30, 87, 27, 87, 32, 94, 36, 98, 43, 98, 51, 94, 59, 97, 58, 91, 64, 82, 67, 86, 68, 73, 71, 59, 70);
	poly("ice", 55, 56, 69, 46, 74, 36, 81, 29, 88, 26, 86, 32, 93, 35, 96, 40, 96, 49, 91, 58, 86, 61, 88, 60, 80, 65, 74, 65, 77, 62, 68, 64, 60, 61);
	poly("white", 62, 51, 69, 46, 74, 36, 81, 29, 88, 26, 86, 32, 92, 35, 94, 45, 89, 54, 84, 55, 80, 59, 81, 56, 73, 59, 75, 55, 68, 56);
	poly("light", 70, 43, 74, 34, 81, 28, 89, 25, 88, 31, 94, 34, 97, 41, 97, 49, 94, 54, 93, 50, 90, 55, 88, 50, 83, 53, 82, 48, 77, 48, 76, 44);
	poly("snow", 70, 44, 73, 35, 80, 28, 89, 25, 87, 31, 92, 33, 95, 38, 95, 46, 92, 48, 92, 44, 89, 49, 87, 45, 84, 47, 83, 43, 77, 45, 78, 41);
	poly("snow", 65, 48, 71, 41, 75, 39, 70, 46);
	// Round rump, chest bib and back feet. The toes stay planted as the head dips.
	map = (x, y) => [x + (x - 43) * 0.09, y + (bob * Math.max(0, 76 - y)) / 36];
	poly("shade", 25, 46, 56, 45, 61, 49, 65, 56, 70, 60, 73, 67, 73, 72, 70, 76, 64, 78, 23, 78, 17, 76, 15, 71, 16, 65, 21, 59);
	poly("blue", 23, 51, 55, 46, 62, 52, 65, 59, 69, 61, 72, 66, 71, 72, 65, 76, 24, 76, 17, 73, 16, 68, 20, 61);
	poly("ice", 22, 48, 55, 48, 62, 54, 66, 62, 70, 64, 67, 65, 68, 70, 64, 73, 54, 74, 24, 74, 17, 70, 19, 64, 23, 60);
	poly("white", 23, 49, 53, 50, 62, 56, 63, 62, 60, 61, 60, 67, 55, 71, 43, 74, 24, 73, 18, 70, 21, 63, 24, 61, 21, 61, 24, 56);
	poly("snow", 24, 50, 55, 50, 54, 59, 51, 63, 50, 61, 47, 68, 44, 71, 35, 71, 30, 66, 28, 61, 26, 64, 26, 59, 21, 62, 23, 55);
	poly("blue", 57, 69, 60, 65, 65, 65, 61, 67, 60, 70, 66, 71, 68, 74, 64, 76, 54, 76);
	poly("white", 56, 70, 62, 70, 66, 72, 65, 75, 53, 75);
	// Two scarf tails trail behind the knot.
	map = (x, y) => [x + breeze * Math.max(0, (y - 51) / 5), y + bob * 0.7 - breeze * Math.max(0, (x - 54) / 3)];
	poly("plum", 52, 49, 61, 49, 63, 55, 68, 60, 66, 67, 59, 64, 55, 58);
	poly("violet", 53, 48, 60, 47, 63, 53, 67, 54, 70, 56, 69, 64, 66, 63, 65, 65, 63, 63, 59, 63, 55, 56);
	poly("lilac", 56, 51, 61, 50, 64, 54, 69, 55, 70, 58, 63, 56);
	poly("silk", 60, 59, 69, 61, 69, 62, 60, 60);
	map = (x, y) => [x, y + 1 + bob * 0.75 + tilt * (x - 39) * 0.45];
	poly("plum", 20, 43, 59, 43, 62, 47, 61, 52, 56, 55, 47, 57, 30, 57, 22, 54, 19, 50);
	poly("violet", 20, 44, 60, 44, 61, 50, 55, 53, 48, 55, 30, 55, 21, 52);
	poly("lilac", 21, 48, 53, 49, 59, 47, 59, 50, 50, 53, 30, 54, 23, 52);
	box("silk", 26, 51, 6, 2);
	poly("plum", 48, 53, 54, 52, 58, 55, 55, 58, 49, 57);
	poly("lilac", 48, 52, 54, 51, 57, 54, 53, 56, 49, 55);
	glint(52, 54, 3);
	// Ears and cheeks move as a unit, with a smaller independent ear flick.
	const head = (x: number, y: number) => [x - tilt * (y - 42), y + bob + tilt * (x - 39) - Math.max(0, 32 - y) * 0.105];
	map = head;
	poly("ice", 17, 31, 24, 21, 35, 22, 51, 22, 55, 21, 62, 31);
	for (const side of [-1, 1]) {
		map = (x, y) => head(39 + side * (x - 39 - Math.max(0, 27 - y) * 0.16 + ear * Math.max(0, 27 - y) * (side < 0 ? 0.42 : 0.16)), y + ear * Math.max(0, 25 - y) * (side < 0 ? 0.52 : 0.24));
		poly("shade", 45, 26, 51, 20, 59, 13, 64, 10, 68, 10, 69, 15, 69, 28, 67, 37, 53, 34);
		poly("white", 45, 26, 55, 16, 63, 10, 67, 10, 68, 17, 67, 32, 64, 36, 56, 32);
		poly("snow", 46, 26, 55, 16, 64, 10, 66, 10, 66, 18, 61, 27, 61, 32, 55, 33);
		poly("pink", 52, 25, 59, 19, 64, 15, 65, 24, 64, 33, 58, 31);
		poly("ear", 58, 21, 64, 15, 64, 22, 62, 19);
		poly("rose", 54, 26, 61, 21, 63, 22, 63, 31, 60, 28, 59, 30);
		poly("snow", 55, 26, 60, 24, 59, 27, 63, 29, 59, 30, 61, 34, 53, 32);
	}
	map = head;
	poly("shade", 10, 35, 15, 29, 24, 23, 33, 21, 46, 21, 56, 24, 65, 30, 69, 36, 73, 39, 69, 41, 71, 44, 64, 45, 65, 47, 56, 51, 46, 53, 31, 53, 19, 50, 14, 46, 7, 44, 10, 41, 5, 40);
	poly("blue", 10, 33, 17, 28, 26, 22, 37, 22, 50, 22, 60, 25, 66, 30, 68, 35, 73, 38, 68, 40, 70, 43, 62, 44, 64, 46, 57, 49, 47, 51, 31, 52, 18, 48, 14, 45, 8, 44, 11, 41, 6, 39);
	poly("white", 12, 31, 17, 27, 26, 21, 34, 21, 38, 22, 43, 21, 53, 21, 61, 26, 66, 31, 66, 34, 71, 37, 65, 38, 68, 41, 61, 42, 62, 45, 55, 48, 44, 50, 31, 50, 20, 47, 16, 44, 10, 43, 12, 40, 6, 39);
	poly("snow", 10, 32, 17, 27, 25, 22, 31, 21, 36, 22, 40, 24, 45, 21, 51, 22, 58, 24, 64, 30, 64, 34, 60, 32, 63, 36, 58, 35, 58, 42, 54, 45, 46, 47, 30, 47, 21, 45, 16, 42, 9, 42, 13, 39, 6, 38, 11, 35);
	poly("ice", 31, 21, 38, 22, 43, 21, 49, 22, 44, 24, 42, 23, 39, 26, 35, 24, 36, 23);
	poly("light", 10, 33, 15, 29, 12, 34, 16, 34, 11, 37, 7, 37);
	// Snap the face to whole half-cells to keep both eyes and the nose
	// readable even when a head tilt moves the cheeks between rows.
	const n = Math.max(1, Math.round(5 * sx)),
		mid = 39 * sx;
	const eyes = Math.round((34 + bob) * sy);
	for (const side of [-1, 1]) {
		const x = Math.round(mid + side * Math.round(13 * sx) - n / 2);
		const y = eyes + side * Math.round(tilt * 13 * sy);
		const rows = happy || blink >= 0.6 ? 1 : Math.max(1, Math.round((8 - 6 * blink) * sy));
		const rect = (k: Ink, l: number, t: number, w: number, h: number) => {
			for (let i = t; i < t + h; i++) grid[i]?.fill(index[k], l, l + w);
		};
		const blush = Math.max(1, Math.round(7 * sx));
		rect("rose", Math.round(mid + side * 19 * sx - blush / 2), y + Math.max(1, Math.round(5 * sy)), blush, 1);
		if (happy && width >= 32) {
			rect("eye", x, y - 1, n, 1);
			rect("eye", x - 1, y, 1, 1);
			rect("eye", x + n, y, 1, 1);
		} else rect("eye", x, y - Math.floor(rows / 2), n, rows);
		if (side < 0) continue;
		const nose = Math.round(mid - n / 2),
			top = eyes + Math.max(1, Math.round(4 * sy));
		rect("eye", nose, top, n, 1);
		if (happy && width >= 32) rect("pink", nose, top + 1, n, 1);
	}
	// Keep the far front paw on the snow; lift and turn the near paw to show its pads.
	for (const side of [-1, 1]) {
		const lift = side === 1 ? paw : 0;
		if (lift > 0) {
			map = (x, y) => [x + wave * lift * 3, y];
			poly("blue", 43, 61, 49, 57, 55 + lift * 8, 61 - lift * 8, 57 + lift * 8, 68 - lift * 6, 52, 71, 45, 70);
			poly("white", 44, 60, 49, 58, 54 + lift * 8, 62 - lift * 8, 55 + lift * 8, 67 - lift * 6, 52, 69, 45, 69);
		}
		map = (x, y) => [39 + side * x + lift * (10 + wave * 4 + (75 - y) * 0.18), y - lift * 14 + (bob * Math.max(0, 70 - y)) / 30];
		poly("blue", 5, 61, 14, 59, 17, 64, 16, 69, 19, 72, 18, 77, 14, 79, 5, 79, 2, 76, 2, 71, 4, 69);
		poly("white", 6, 60, 14, 60, 15, 66, 13, 70, 17, 72, 17, 76, 13, 77, 5, 77, 3, 75, 4, 71, 6, 70);
		poly("snow", 6, 60, 13, 60, 13, 66, 11, 69, 15, 71, 16, 74, 13, 75, 5, 75, 4, 73, 6, 70);
		box("ice", 8, 74, 1, 3);
		box("ice", 12, 74, 1, 3);
		if (lift > 0.4) {
			poly("shade", 1, 70, 1, 63, 4, 59, 12, 59, 16, 62, 17, 68, 15, 73, 12, 75, 6, 75);
			poly("snow", 2, 69, 2, 63, 5, 60, 12, 60, 15, 63, 16, 67, 14, 72, 10, 74, 6, 73);
			for (const [x, y] of [
				[4, 64],
				[8, 62],
				[12, 64],
			])
				box("pink", x, y, 2, 3);
			poly("pink", 6, 71, 6, 68, 9, 66, 12, 68, 12, 71, 9, 70);
		}
	}
	if (heart > 0) {
		const z = heart;
		map = (x, y) => [80 + x * z, 19 + (y - 6) * z - 2 * z];
		poly("ruby", 0, 9, -7, 2, -7, -2, -5, -4, -2, -4, 0, -2, 2, -4, 5, -4, 7, -2, 7, 2);
		poly("heart", 0, 7, -7, 1, -7, -2, -5, -4, -2, -4, 0, -2, 2, -4, 5, -4, 7, -2, 7, 1);
		box("snow", -5, -2, 3, 2);
	}
	return grid;
}
