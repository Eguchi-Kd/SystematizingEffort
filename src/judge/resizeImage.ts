// 写真を送る前に縮める(JUDGE_SPEC 8.2)。変換後の画像だけを送るので、位置情報などの付加情報も消える
export const MAX_LONG_SIDE = 1024;
export const JPEG_QUALITY = 0.85;

export const UNREADABLE_PHOTO_MESSAGE =
  "この写真は読み込めませんでした。JPEGかPNGで試してください";

export class PhotoError extends Error {
  constructor() {
    super(UNREADABLE_PHOTO_MESSAGE);
    this.name = "PhotoError";
  }
}

/** 長い辺を maxLongSide 以下に縮めた大きさ。小さい写真は拡大しない */
export function fitSize(
  width: number,
  height: number,
  maxLongSide = MAX_LONG_SIDE,
): { width: number; height: number } {
  if (!(width > 0 && height > 0)) throw new PhotoError();
  const scale = Math.min(1, maxLongSide / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/**
 * 写真を読み、向きの情報を反映して縮め、JPEG(品質0.85)にする。
 * 読めない形式なら PhotoError
 */
export async function resizePhoto(file: Blob): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    // imageOrientation: "from-image" で、写真の向きの情報を反映する
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new PhotoError();
  }
  try {
    const { width, height } = fitSize(bitmap.width, bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new PhotoError();
    ctx.drawImage(bitmap, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY),
    );
    if (!blob) throw new PhotoError();
    return blob;
  } finally {
    bitmap.close();
  }
}
