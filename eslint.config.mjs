import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = [
  ...nextVitals,
  ...nextTs,
  {
    ignores: [
      ".next/**",
      "out/**",
      "node_modules/**",
      "src/components/glass/**",
      "src/components/popup.tsx",
      "src/components/press.ts",
      "src/components/segments.tsx",
      "src/components/button.tsx",
      "src/components/checkbox.tsx",
      "src/components/meter.tsx",
      "src/components/switch.tsx",
      "src/components/types.ts",
    ],
  },
];

export default eslintConfig;
