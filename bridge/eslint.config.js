import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist"] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ["**/*.ts"],
    rules: {
      // 外から来たデータを確認なしで型の上書きで通さない(JUDGE_SPEC 5.1)
      "@typescript-eslint/no-explicit-any": "error",
    },
  },
);
