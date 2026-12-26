import Art from "./Art";

export type MascotPose = "wave" | "point" | "read" | "sit";

interface MascotProps {
  pose: MascotPose;
  /** 吹き出しの文。操作の案内だけを書く(褒める・励ます・心配する文は書かない) */
  says?: string;
  size?: number;
}

/**
 * 案内役「メバエ」。種から芽が出た小さな生き物(このアプリのオリジナル)。
 * 表情は1種類だけ。記録の結果に反応して絵を変えない。AI審判の結果や理由の入力の場所には出さない
 */
export default function Mascot({ pose, says, size = 96 }: MascotProps) {
  return (
    <div className="flex items-end gap-3" data-testid="mascot" data-pose={pose}>
      <Art id={`mascot-${pose}`} size={size} />
      {says && (
        <p className="card relative mb-4 px-4 py-3 text-label">
          {says}
        </p>
      )}
    </div>
  );
}
