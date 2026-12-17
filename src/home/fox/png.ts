import { crc32, deflateSync } from "node:zlib";
import { colors, drawScarf, type Pose } from "./sprites.ts";

function chunk(type: string, bytes: Buffer) {
	const block = Buffer.alloc(bytes.length + 12);
	block.writeUInt32BE(bytes.length);
	block.write(type, 4);
	bytes.copy(block, 8);
	block.writeUInt32BE(crc32(block.subarray(4, -4)), block.length - 4);
	return block;
}

// Palette entry zero is transparent. Expand in integer steps before sending
// to the terminal so interpolation cannot soften the original 48×38 sprite.
const palette = chunk("PLTE", Buffer.from("000000" + colors.join(""), "hex"));
const alpha = chunk("tRNS", Buffer.from([0]));
const end = chunk("IEND", Buffer.alloc(0));

export function pixelFrame(pose: Pose) {
	const grid = drawScarf(pose);
	const scale = 12;
	const widthPx = grid[0].length * scale,
		heightPx = grid.length * scale;
	const header = Buffer.alloc(13);
	header.writeUInt32BE(widthPx);
	header.writeUInt32BE(heightPx, 4);
	header[8] = 8;
	header[9] = 3;
	const stride = widthPx + 1;
	const raw = Buffer.alloc(stride * heightPx);
	for (const [y, row] of grid.entries()) {
		const start = y * scale * stride;
		for (const [x, key] of row.entries()) {
			if (key) raw.fill(key, start + 1 + x * scale, start + 1 + (x + 1) * scale);
		}
		for (let n = 1; n < scale; n++) raw.copy(raw, start + n * stride, start, start + stride);
	}
	const png = Buffer.concat([
		Buffer.from("89504e470d0a1a0a", "hex"),
		chunk("IHDR", header),
		palette,
		alpha,
		chunk("IDAT", deflateSync(raw)),
		end,
	]);
	return { data: png.toString("base64"), widthPx, heightPx };
}
