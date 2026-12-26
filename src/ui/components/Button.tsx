import type { ButtonHTMLAttributes } from "react";

export type ButtonVariant = "primary" | "accent" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** 横幅いっぱいにする */
  block?: boolean;
}

// 押せる高さは 48px 以上にする。sm は見た目 40px で、上下の余白で 48px にそろえる
const sizes: Record<ButtonSize, string> = {
  sm: "min-h-10 my-1 px-3 text-sm",
  md: "min-h-12",
  lg: "min-h-14 text-base",
};

/** 押すと沈む立体ボタン */
export default function Button({
  variant = "primary",
  size = "md",
  block = false,
  className = "",
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`btn btn-${variant} ${sizes[size]} ${block ? "w-full" : ""} ${className}`}
      {...props}
    />
  );
}
