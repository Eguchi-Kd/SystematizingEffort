// PixelLab で作ったドット絵(public/art/)を表示する
import { artUrl, type ArtId } from "./artUrl";

export type { ArtId };

interface ArtProps {
  id: ArtId;
  /** 表示する大きさ(px)。正方形 */
  size: number;
  /** 意味のある絵なら説明。飾りなら省く(読み上げない) */
  alt?: string;
  className?: string;
}

export default function Art({ id, size, alt, className = "" }: ArtProps) {
  return (
    <img
      src={artUrl(id)}
      width={size}
      height={size}
      alt={alt ?? ""}
      aria-hidden={alt ? undefined : true}
      draggable={false}
      className={`pixel inline-block shrink-0 select-none object-contain ${className}`}
    />
  );
}
