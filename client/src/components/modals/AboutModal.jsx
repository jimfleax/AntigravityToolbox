import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "../ui/dialog.jsx";
import {
  ExternalLink,
  Mail,
  Github,
  Linkedin,
  Globe,
  MessageCircle,
  BookOpen,
} from "lucide-react";

const DEVELOPER_LINKS = [
  {
    id: "portfolio",
    label: "Portfolio",
    href: "https://jimfleax.in",
    icon: Globe,
  },
  {
    id: "github",
    label: "GitHub",
    href: "https://github.com/jimfleax",
    icon: Github,
  },
  {
    id: "linkedin",
    label: "LinkedIn",
    href: "https://www.linkedin.com/in/jimfleax",
    icon: Linkedin,
  },
  {
    id: "x",
    label: "X (Twitter)",
    href: "https://x.com/jimfleax",
    icon: ExternalLink,
  },
  {
    id: "substack",
    label: "Substack",
    href: "https://jimfleax.substack.com",
    icon: BookOpen,
  },
  {
    id: "whatsapp",
    label: "WhatsApp",
    href: "https://wa.link/q4kxyg",
    icon: MessageCircle,
  },
  {
    id: "email",
    label: "Email",
    href: "mailto:reetabrata.bhandari@gmail.com",
    icon: Mail,
  },
];

const APP_HIGHLIGHTS = [
  "Browse and organize Antigravity conversations across all workspaces",
  "Instant full-text search across titles, messages, and projects",
  "Clean turn-by-turn transcript viewer and artifact previewer",
  "Optional encrypted Google Drive backup and restore",
];

export function AboutModal({ isOpen, onClose, appVersion }) {
  const handleLinkClick = (event, href) => {
    if (href.startsWith("http") && window.electronAPI?.openExternal) {
      event.preventDefault();
      window.electronAPI.openExternal(href);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-lg bg-card border-border-subtle p-0 overflow-hidden gap-0">
        {/* Header / App Details */}
        <DialogHeader className="p-6 pb-5 border-b border-border-subtle bg-canvas/60">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-xl bg-card border border-border-subtle shadow-xs flex items-center justify-center shrink-0 p-1.5">
              <img
                src="/icon-192x192.png"
                alt="Antigravity Toolbox"
                className="w-full h-full object-contain rounded-lg"
              />
            </div>
            <div className="min-w-0 text-left">
              <div className="flex items-center gap-2 flex-wrap">
                <DialogTitle className="text-base font-semibold text-text-main">
                  Antigravity Toolbox
                </DialogTitle>
                {appVersion && (
                  <span className="text-[11px] font-mono text-accent-blue px-2 py-0.5 rounded-full bg-accent-blue-surface border border-accent-blue-border">
                    {appVersion}
                  </span>
                )}
              </div>
              <DialogDescription className="text-xs text-text-muted mt-1 leading-relaxed">
                Your local hub to catalog, search, view, and organize
                Antigravity agent conversations across all workspaces.
              </DialogDescription>
            </div>
          </div>

          <ul className="mt-4 grid grid-cols-1 gap-1.5 text-xs text-text-muted">
            {APP_HIGHLIGHTS.map((item) => (
              <li key={item} className="flex items-start gap-2">
                <span
                  className="w-1.5 h-1.5 rounded-full bg-accent-blue shrink-0 mt-1.5"
                  aria-hidden="true"
                />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </DialogHeader>

        {/* About Developer */}
        <div className="p-6 space-y-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">
            About Developer
          </div>

          <div className="flex items-start gap-3.5">
            <img
              src="/developer-icon.png"
              alt="Reetabrata Bhandari (Jim Fleax)"
              className="w-12 h-12 rounded-xl border border-border-subtle object-cover shrink-0 bg-canvas"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm font-semibold text-text-main">
                  Reetabrata Bhandari
                </h3>
                <span className="text-xs text-text-muted font-mono">
                  @jimfleax
                </span>
              </div>
              <p className="text-xs text-text-muted mt-1 leading-relaxed">
                Self-taught full-stack developer passionate about crafting
                sleek, intuitive interfaces and reliable apps that make everyday
                workflows simpler and more enjoyable.
              </p>
            </div>
          </div>

          {/* Developer Links */}
          <div className="flex flex-wrap gap-2 pt-1">
            {DEVELOPER_LINKS.map((link) => {
              const Icon = link.icon;
              return (
                <a
                  key={link.id}
                  href={link.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => handleLinkClick(e, link.href)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-text-main bg-canvas border border-border-subtle hover:bg-surface-hover hover:border-border hover:text-accent-blue transition-colors"
                >
                  <Icon className="w-3.5 h-3.5 text-text-muted" />
                  <span>{link.label}</span>
                </a>
              );
            })}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
