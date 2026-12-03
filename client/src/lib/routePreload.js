export const routeLoaders = {
  "/": () =>
    import("../pages/HomePage.jsx").then((m) => ({
      default: m.default ?? m.HomePage,
    })),
  "/conversations": () =>
    import("../pages/ConversationsPage.jsx").then((m) => ({
      default: m.default ?? m.ConversationsPage,
    })),
  "/artifacts": () =>
    import("../pages/ArtifactsPage.jsx").then((m) => ({
      default: m.default ?? m.ArtifactsPage,
    })),
  "/skills": () =>
    import("../pages/SkillsPage.jsx").then((m) => ({
      default: m.default ?? m.SkillsPage,
    })),
  "/usage": () =>
    import("../pages/UsagePage.jsx").then((m) => ({
      default: m.default ?? m.UsagePage,
    })),
  "/sync": () =>
    import("../pages/SyncPage.jsx").then((m) => ({
      default: m.default ?? m.SyncPage,
    })),
  "/settings": () =>
    import("../pages/SettingsPage.jsx").then((m) => ({
      default: m.default ?? m.SettingsPage,
    })),
  "/signin": () =>
    import("../pages/SignInPage.jsx").then((m) => ({
      default: m.default ?? m.SignInPage,
    })),
  "/transcript": () =>
    import("../pages/TranscriptPage.jsx").then((m) => ({
      default: m.default ?? m.TranscriptPage,
    })),
};

const preloadedRoutes = new Set();

/**
 * Preloads a lazy route chunk on hover/focus so navigation commits without chunk fetch delay.
 * @param {string} path
 */
export function preloadRoute(path) {
  const loader = routeLoaders[path];
  if (!loader || preloadedRoutes.has(path)) return;
  preloadedRoutes.add(path);
  loader().catch(() => {
    preloadedRoutes.delete(path);
  });
}
