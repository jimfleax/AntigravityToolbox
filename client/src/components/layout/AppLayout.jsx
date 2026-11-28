import * as React from 'react';
import { Outlet } from 'react-router-dom';
import { Sidebar } from './Sidebar.jsx';
import { TitleBar } from './TitleBar.jsx';
import { SearchModal } from '../modals/SearchModal.jsx';
import { ToastProvider } from '../ui/toast.jsx';
import { PageSkeleton } from '../common/PageSkeleton.jsx';

export function AppLayout() {
  const [searchOpen, setSearchOpen] = React.useState(false);

  // Global Cmd+K / Ctrl+K listener
  React.useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  return (
    <ToastProvider>
      <div className="flex flex-col min-h-screen bg-canvas text-text-main font-sans">
        <TitleBar />
        <div className="flex flex-1 min-h-0">
          <Sidebar onOpenSearch={() => setSearchOpen(true)} />

          <div className="flex-1 flex flex-col min-w-0">
            <main className="flex-1 w-full p-4 sm:p-6 md:p-8">
              <React.Suspense fallback={<PageSkeleton />}>
                <Outlet />
              </React.Suspense>
            </main>
          </div>
        </div>

        <SearchModal isOpen={searchOpen} onClose={() => setSearchOpen(false)} />
      </div>
    </ToastProvider>
  );
}
