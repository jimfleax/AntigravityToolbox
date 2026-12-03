import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "../../..");

describe("Repository Directory & Asset Structure Contracts", () => {
  it("removes redundant build/ icon duplicate and keeps canonical electron/assets/icons/", () => {
    expect(fs.existsSync(path.join(ROOT_DIR, "build"))).toBe(false);
    expect(
      fs.existsSync(path.join(ROOT_DIR, "electron", "assets", "icon.png")),
    ).toBe(false);
    expect(
      fs.existsSync(path.join(ROOT_DIR, "electron", "assets", "tray-icon.png")),
    ).toBe(false);
    expect(
      fs.existsSync(
        path.join(ROOT_DIR, "electron", "assets", "icons", "512x512.png"),
      ),
    ).toBe(true);
    expect(
      fs.existsSync(
        path.join(ROOT_DIR, "electron", "assets", "icons", "32x32.png"),
      ),
    ).toBe(true);
  });

  it("keeps test doubles out of server/src/ and inside server/tests/helpers/", () => {
    expect(
      fs.existsSync(
        path.join(
          ROOT_DIR,
          "server",
          "src",
          "services",
          "drive",
          "fakeDriveAdapter.js",
        ),
      ),
    ).toBe(false);
    expect(
      fs.existsSync(
        path.join(ROOT_DIR, "server", "tests", "helpers", "fakeDriveAdapter.js"),
      ),
    ).toBe(true);
  });

  it("organizes server/tests into helpers/, unit/, integration/, and live/ without client tests", () => {
    expect(
      fs.existsSync(path.join(ROOT_DIR, "server", "tests", "clientApi.test.js")),
    ).toBe(false);
    expect(
      fs.existsSync(
        path.join(ROOT_DIR, "server", "tests", "transcriptGrouping.test.js"),
      ),
    ).toBe(false);
    expect(
      fs.existsSync(
        path.join(
          ROOT_DIR,
          "client",
          "src",
          "tests",
          "unit",
          "clientApi.test.js",
        ),
      ),
    ).toBe(true);
    expect(
      fs.existsSync(
        path.join(
          ROOT_DIR,
          "client",
          "src",
          "tests",
          "unit",
          "transcriptGrouping.test.js",
        ),
      ),
    ).toBe(true);
    expect(
      fs.existsSync(
        path.join(
          ROOT_DIR,
          "server",
          "tests",
          "live",
          "phase1.integration.test.js",
        ),
      ),
    ).toBe(true);
  });

  it("eliminates duplicate client fonts, empty services/utils dirs, and relocates ProjectsView", () => {
    expect(
      fs.existsSync(path.join(ROOT_DIR, "client", "src", "services")),
    ).toBe(false);
    expect(fs.existsSync(path.join(ROOT_DIR, "client", "src", "utils"))).toBe(
      false,
    );
    expect(
      fs.existsSync(path.join(ROOT_DIR, "client", "src", "assets", "fonts")),
    ).toBe(false);
    expect(
      fs.existsSync(
        path.join(
          ROOT_DIR,
          "client",
          "public",
          "fonts",
          "product-sans",
          "product-sans-regular.ttf",
        ),
      ),
    ).toBe(true);
    const css = fs.readFileSync(
      path.join(ROOT_DIR, "client", "src", "index.css"),
      "utf8",
    );
    expect(css).toContain("/fonts/product-sans/product-sans-regular.ttf");
    expect(css).not.toContain("./assets/fonts/product-sans/");

    expect(
      fs.existsSync(
        path.join(ROOT_DIR, "client", "src", "lib", "transcriptGrouping.js"),
      ),
    ).toBe(true);
    expect(
      fs.existsSync(
        path.join(
          ROOT_DIR,
          "client",
          "src",
          "components",
          "projects",
          "ProjectsView.jsx",
        ),
      ),
    ).toBe(true);
    expect(
      fs.existsSync(
        path.join(
          ROOT_DIR,
          "client",
          "src",
          "components",
          "conversations",
          "ProjectsView.jsx",
        ),
      ),
    ).toBe(false);
  });
});
