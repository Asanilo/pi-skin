// One dot is half a terminal cell. All poses share this grid and baseline.
export const W = 46,
	H = 42;
export const colors = {
	w: "#FFF4E9",
	c: "#FFE0D1",
	l: "#E8C7D6",
	s: "#C098B9",
	d: "#8E678D",
	k: "#533954",
	p: "#FF9DA8",
	r: "#C75877",
	e: "#261C34",
	y: "#FFCF54",
	g: "#DE782C",
	f: "#FFFFF8",
};
export type Dot = keyof typeof colors;
export const stills: Pose[] = [{}, { turn: 1, tilt: -0.3 }, { lie: 1, smile: true }];
export type Pose = {
	turn?: number;
	lie?: number;
	tilt?: number;
	smile?: boolean;
};

// Left half of the head, from the ear tip to the chin, including the centre column.
const cheek = [
	".....wwww.......",
	"....wfffww......",
	"...lwfrrwww...w.",
	"...swrrppwww.www",
	"...swrppppwwwwww",
	"...swpppwcwwwwww",
	"...slppwcwwwwwfw",
	"...slwwwwwwwwfff",
	"...lwwwwwwwwwwww",
	"..wwwwwwwwwwwwww",
	".wwwwwwwwwwwwwww",
	"..wwwwwwwwwwwwww",
	".wwwwwwwwwwwwwww",
	".wwwwwwwwwwwwwww",
	"wwwwwwwwwwwwwwww",
	"wwwpppcwwwwwwwww",
	"lwwwccfwwwwwwwww",
	".slwwwwwwwwwwwww",
	"..sslwwwwwwwwwww",
	"..dssllwwwwwwwww",
	"....dsslcwwwwwww",
	"......dssllcwwww",
	".........dssllcw",
];
const bib = [
	".....wwwwwwwwwww.....",
	"...cwwwwwwwwwwwwwc...",
	"..cwwwwwwwwwwwwwwwc..",
	".lwwwwwwwwwwwwwwwwwl.",
	"lwwwwwwwwwwwwwwwwwwwl",
	"lwwwwwwwwwwwwwwwwwwwl",
	"slwwwwwwwwwwwwwwwwwls",
	".sslcwwwwwwwwwwwclss.",
	"...dslwwcwwwcwwlsd...",
	".....dslslwlslsd.....",
	"........dslsd........",
];
const paw = ["..lwwl..", ".wwffww.", ".wwwwww.", "wwwwwwww", "lwwwwwwl", "slwlwlws", ".dlslsd."];
const daisy = [
	"..ff...ff.",
	"..fff.ffl.",
	"...fflffl.",
	"ffflgggl..",
	"lffgyyygff",
	".slgyyglff",
	"..ffggfsl.",
	".fffslffl.",
	".lfsl.lls.",
];

// Three sections of a fluffy tail. Each control point is (x, y, radius).
const wrapped = [
	[33, 26, 4],
	[41, 27, 5],
	[36, 34, 5],
	[29, 35, 5],
	[21, 36, 5],
	[13, 34, 6],
	[9, 31, 7],
	[7, 28, 7],
	[6, 24, 4],
	[9, 21, 0],
];
const raised = [
	[24, 32, 4],
	[29, 36, 6],
	[38, 34, 7],
	[36, 28, 8],
	[36, 24, 8],
	[37, 20, 7],
	[37, 17, 6],
	[36, 14, 4],
	[34, 11, 3],
	[31, 10, 0],
];
const curled = [
	[25, 15, 6],
	[34, 13, 7],
	[38, 18, 7],
	[37, 25, 7],
	[38, 31, 7],
	[36, 34, 7],
	[31, 35, 6],
	[27, 35, 6],
	[22, 36, 4],
	[19, 39, 0],
];

export function drawFox(p: Pose = {}, width = W, height = H) {
	const { turn = 0, lie = 0, tilt = 0 } = p;
	const sx = width / W,
		sy = height / H;
	const blank = () => Array.from({ length: height }, () => Array<Dot | undefined>(width).fill(undefined));
	const dots = blank();
	const layer = blank();
	// Pick the central sample of each output dot. Draw contours at the
	// destination size so the line is continuous even in the settings icon.
	function samples(count: number, scale: number) {
		const indices: number[] = [];
		for (let i = 0; i < count; i++) indices[Math.floor((i + 0.5) / scale)] = i;
		return indices;
	}
	const xs = samples(width, sx),
		ys = samples(height, sy);
	const mix = (sit: number, up: number, down: number) => sit + (up - sit) * turn + (down - sit) * lie;
	// Outline each piece before the next one covers it, so white fur stays
	// readable where the paws, ruff, head and tail overlap.
	function outlined(paint: () => void, ink: Dot = "k") {
		for (const row of layer) row.fill(undefined);
		paint();
		for (let y = 0; y < height; y++)
			for (let x = 0; x < width; x++) {
				const dot = layer[y][x];
				if (dot) dots[y][x] = dot;
				else if (layer[y][x - 1] || layer[y][x + 1] || layer[y - 1]?.[x] || layer[y + 1]?.[x])
					dots[y][x] = ink;
			}
	}
	const put = (x: number, y: number, k: Dot) => {
		x = xs[Math.round(x)];
		y = ys[Math.round(y)];
		if (x !== undefined && y !== undefined) layer[y][x] = k;
	};
	function stamp(sprite: string[], x: number, y: number) {
		sprite.forEach((row, j) =>
			[...row].forEach((k, i) => {
				if (k !== ".") put(x + i, y + j, k as Dot);
			}),
		);
	}
	function oval(x: number, y: number, w: number, h: number, k: Dot) {
		for (let j = Math.floor(y - h) + 1; j < y + h; j++) {
			const extent = w * Math.sqrt(Math.max(0, 1 - ((j - y) / h) ** 2));
			for (let i = Math.ceil(x - extent); i <= x + extent; i++) put(i, j, k);
		}
	}
	const spine = wrapped.map((pt, i) => pt.map((v, j) => mix(v, raised[i][j], curled[i][j])));
	const tail: { x: number; y: number; r: number }[] = [];
	for (let i = 0; i <= 36; i++) {
		const a = Math.min(2, Math.floor(i / 12)) * 3;
		const t = i / 12 - a / 3,
			u = 1 - t;
		const [x, y, r] = [0, 1, 2].map(
			(j) =>
				spine[a][j] * u ** 3 +
				3 * spine[a + 1][j] * u * u * t +
				3 * spine[a + 2][j] * u * t * t +
				spine[a + 3][j] * t ** 3,
		);
		tail.push({ x, y, r });
	}
	function plume() {
		outlined(() => {
			for (const { x, y, r } of tail) oval(x, y, r, r, "s");
			for (const { x, y, r } of tail) if (r > 1) oval(x, y - r * 0.34, r * 0.91, r * 0.7, "l");
			for (const { x, y, r } of tail) if (r > 1) oval(x, y - r * 0.53, r * 0.8, r * 0.5, "w");
			for (const i of [12, 17, 21, 24]) {
				const { x, y, r } = tail[i];
				oval(x, y - r * 0.05, r * 0.34, r * (i === 21 ? 0.6 : 0.38), "w");
			}
		});
	}
	const cx = Math.round(mix(26, 17, 16)),
		cy = Math.round(mix(14, 15, 23));
	const feet = Math.round(mix(27, 32, 32));
	const chest = Math.round(mix(26, 17, 14));
	const tailBehind = turn > 0.45 || lie > 0.45;
	if (tailBehind) plume();
	// Haunches and the soft white bib.
	const bx = mix(26, 19, 22),
		by = mix(27, 30, 25);
	outlined(() => {
		oval(bx, by, 12 + 6 * lie, 9 + lie, "d");
		oval(bx, by, 11.5 + 6 * lie, 8.5 + lie, "s");
		oval(bx, by - 2, 11 + 5 * lie, 8 + lie, "w");
	}, "d");
	if (!tailBehind) plume();

	outlined(() => stamp(bib, chest - 10, Math.round(mix(18, 21, 24))), "d");
	for (const side of [-1, 1]) outlined(() => stamp(paw, chest + side * 4.5 - 3.5, feet));
	// Small integer shears keep the ear and flower pixel clusters intact.
	function face(x: number, y: number, k: Dot) {
		const dx = x - Math.round(tilt * (y - 6));
		const dy = y + Math.round(tilt * dx);
		put(cx + dx, cy + dy, k);
	}
	outlined(
		() =>
			cheek.forEach((row, j) =>
				[...row].forEach((k, i) => {
					if (k === ".") return;
					for (const side of [-1, 1]) {
						face(side * (15 - i), j - 12, k as Dot);
					}
				}),
			),
		"k",
	);
	function detail(x: number, y: number, sprite: string[]) {
		const left = x - Math.floor(sprite[0].length / 2),
			top = y - Math.floor(sprite.length / 2);
		sprite.forEach((row, j) =>
			[...row].forEach((k, i) => {
				const line = dots[top + j];
				if (line && left + i >= 0 && left + i < width && k !== ".") line[left + i] = k as Dot;
			}),
		);
	}
	const flowerX = Math.max(4, cx - 11 + Math.round(11 * tilt)),
		flowerY = cy - 6 - Math.round(6 * tilt);
	if (width < 33) {
		const flower = width < 22 ? [".fk", "fyf", "kf."] : [".fkf.", "kfyfk", "fyygf", "kfgfk", ".fkf."];
		detail(Math.round(flowerX * sx), Math.round(flowerY * sy), flower);
	} else outlined(() => stamp(daisy, flowerX - 4, flowerY - 4));
	// Stamp facial features on the final grid. Sampling them along with
	// the fur could drop the nose or make one eye wider than the other.
	function feature(x: number, y: number, sprite: string[]) {
		const dx = x - Math.round(tilt * (y - 6));
		detail(Math.floor((cx + dx + 0.5) * sx), Math.floor((cy + y + Math.round(tilt * dx) + 0.5) * sy), sprite);
	}
	const n = Math.max(1, Math.round(3 * Math.min(sx, sy)));
	const smile = n === 3 ? [".eee.", "ee.ee"] : n === 2 ? [".e.", "e.e"] : ["e"];
	const eye = p.smile ? smile : Array(n).fill("e".repeat(n));
	for (const side of [-1, 1]) feature(side * 5, 2, eye);
	feature(0, 5, n === 3 ? ["eee", ".e."] : ["e"]);
	return dots;
}
