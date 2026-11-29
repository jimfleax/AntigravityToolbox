import * as React from 'react';
import { Outlet } from 'react-router-dom';
import { Sidebar } from './Sidebar.jsx';
import { TitleBar } from './TitleBar.jsx';
import { ToastProvider } from '../ui/toast.jsx';
import { PageSkeleton } from '../common/PageSkeleton.jsx';
import { AsyncBoundary } from '../common/AsyncBoundary.jsx';

const SearchModal = React.lazy(() =>
  import('../modals/SearchModal.jsx').then((m) => ({ default: m.default ?? m.SearchModal }))
);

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
              <AsyncBoundary variant="page" fallback={<PageSkeleton />}>
                <Outlet />
              </AsyncBoundary>
            </main>
          </div>
        </div>

        {searchOpen && (
          <React.Suspense fallback={null}>
            <SearchModal isOpen={searchOpen} onClose={() => setSearchOpen(false)} />
          </React.Suspense>
        )}
      </div>
    </ToastProvider>
  );
}
