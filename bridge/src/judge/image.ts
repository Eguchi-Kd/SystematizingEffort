// 写真の確認(JUDGE_SPEC 5.2)。大きさと先頭のバイトだけを見る
import { JudgeError } from "./types.js";

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

const JPEG_MAGIC = [0xff, 0xd8, 0xff];
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function startsWith(image: Uint8Array, magic: number[]): boolean {
  return image.length >= magic.length && magic.every((b, i) => image[i] === b);
}

export function checkImage(image: Uint8Array): "image/jpeg" | "image/png" {
  if (image.length === 0) throw new JudgeError("image_unreadable", "画像が空です");
  if (image.length > MAX_IMAGE_BYTES) throw new JudgeError("image_unreadable", "画像が10MBを超えています");
  if (startsWith(image, JPEG_MAGIC)) return "image/jpeg";
  if (startsWith(image, PNG_MAGIC)) return "image/png";
  throw new JudgeError("image_unreadable", "JPEGでもPNGでもありません");
}
