import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const STATIC_ROUTE_PAGES = [
  {
    route: "privacy",
    title: "Privacy Policy — Antigravity Toolbox",
    description:
      "Privacy Policy and Google API Limited Use disclosure for Antigravity Toolbox.",
  },
  {
    route: "privacy-policy",
    title: "Privacy Policy — Antigravity Toolbox",
    description:
      "Privacy Policy and Google API Limited Use disclosure for Antigravity Toolbox.",
  },
  {
    route: "terms",
    title: "Terms and Conditions — Antigravity Toolbox",
    description:
      "Terms and Conditions and MIT License notice for Antigravity Toolbox.",
  },
  {
    route: "terms-and-conditions",
    title: "Terms and Conditions — Antigravity Toolbox",
    description:
      "Terms and Conditions and MIT License notice for Antigravity Toolbox.",
  },
];

function emitLegalRouteFallbacks() {
  let outDir = "dist";
  return {
    name: "emit-legal-route-fallbacks",
    configResolved(config) {
      outDir = config.build.outDir || "dist";
    },
    closeBundle() {
      const resolvedOutDir = path.resolve(__dirname, outDir);
      const indexHtmlPath = path.join(resolvedOutDir, "index.html");
      if (!fs.existsSync(indexHtmlPath)) return;
      const baseHtml = fs.readFileSync(indexHtmlPath, "utf8");

      for (const page of STATIC_ROUTE_PAGES) {
        const routeDir = path.join(resolvedOutDir, page.route);
        fs.mkdirSync(routeDir, { recursive: true });
        const routeHtml = baseHtml
          .replace(/<title>[\s\S]*?<\/title>/, `<title>${page.title}</title>`)
          .replace(
            /<meta\s+name="description"\s+content="[^"]*"\s*\/>/,
            `<meta name="description" content="${page.description}" />`,
          );
        fs.writeFileSync(path.join(routeDir, "index.html"), routeHtml, "utf8");
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), emitLegalRouteFallbacks()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          motion: ["framer-motion"],
          prism: ["prismjs"],
          radix: ["@radix-ui/react-dialog", "@radix-ui/react-slot"],
        },
      },
    },
  },
  server: {
    port: 4173,
  },
});
