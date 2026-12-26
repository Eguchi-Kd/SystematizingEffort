import type { ReactNode } from "react";

/**
 * 入力欄の見出し。直してほしいことがあれば、見出しの隣に赤い字で出す。
 * 理由は、未入力のまま次へ・保存などを押した後にだけ渡す(各画面で決める)
 */
export default function FieldLabel({
  htmlFor,
  error,
  children,
  as = "label",
}: {
  htmlFor?: string;
  error?: string;
  children: ReactNode;
  /** 見出しが1つの入力欄に結び付かない時(曜日のボタンなど)は p にする */
  as?: "label" | "p";
}) {
  const content = (
    <>
      {children}
      {error && (
        <span className="ml-2 text-caption font-bold text-danger" role="alert">
          {error}
        </span>
      )}
    </>
  );
  return as === "label" ? (
    <label htmlFor={htmlFor} className="mb-1 block text-label">
      {content}
    </label>
  ) : (
    <p className="mb-2 text-label">{content}</p>
  );
}
