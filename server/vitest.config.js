import { configDefaults, defineConfig } from "vitest/config";

const isLiveRun = process.argv.some((arg) => arg.includes("tests/live"));

export default defineConfig({
  test: {
    testTimeout: 15000,
    exclude: isLiveRun
      ? [...configDefaults.exclude]
      : [...configDefaults.exclude, "tests/live/**"],
  },
});
