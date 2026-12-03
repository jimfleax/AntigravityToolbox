import { configDefaults, defineConfig } from "vitest/config";

const isLiveRun = process.argv.some((arg) => arg.includes("tests/live"));

export default defineConfig({
  test: {
    exclude: isLiveRun
      ? [...configDefaults.exclude]
      : [...configDefaults.exclude, "tests/live/**"],
  },
});
