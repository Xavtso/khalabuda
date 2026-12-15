import next from "eslint-config-next";
import nextTypescript from "eslint-config-next/typescript";

const config = [
  { ignores: [".next/**", "src/generated/**", "playwright-report/**", "test-results/**", "next-env.d.ts"] },
  ...next,
  ...nextTypescript,
];

export default config;
