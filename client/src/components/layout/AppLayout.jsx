import * as React from 'react';
import { Outlet } from 'react-router-dom';
import { Sidebar } from './Sidebar.jsx';
import { TitleBar } from './TitleBar.jsx';
import { ToastProvider } from '../ui/toast.jsx';
import { PageSkeleton } from '../common/PageSkeleton.jsx';
import { AsyncBoundary } from '../common/AsyncBoundary.jsx';
import { ScrollTopFade, useScrollRefState } from '../common/ScrollTopFade.jsx';

const SearchModal = React.lazy(() =>
  import('../modals/SearchModal.jsx').then((m) => ({ default: m.default ?? m.SearchModal }))
);

const MainScrollContext = React.createContext(null);

export function useMainScrollRef() {
  return React.useContext(MainScrollContext);
}

export function AppLayout() {
  const [searchOpen, setSearchOpen] = React.useState(false);
  const {
    ref: mainScrollRef,
    setRef: setMainScrollRef,
    isScrolled: isMainScrolled
  } = useScrollRefState(2);
  const handleOpenSearch = React.useCallback(() => setSearchOpen(true), []);
  const handleCloseSearch = React.useCallback(() => setSearchOpen(false), []);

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
      <MainScrollContext.Provider value={mainScrollRef}>
        <div
          className="flex flex-col h-screen w-full overflow-hidden bg-canvas text-text-main font-sans"
          style={{
            backgroundImage:
              'radial-gradient(circle at 15% 10%, rgba(66, 133, 244, 0.06), transparent 40%), radial-gradient(circle at 88% 18%, rgba(132, 48, 206, 0.045), transparent 38%), radial-gradient(circle at 80% 88%, rgba(52, 168, 83, 0.045), transparent 42%)'
          }}
        >
          <TitleBar />
          <div className="flex flex-1 min-h-0 overflow-hidden">
            <Sidebar onOpenSearch={handleOpenSearch} />

            <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
              <main
                ref={setMainScrollRef}
                id="app-main-scroll"
                className="relative flex-1 min-h-0 w-full overflow-y-auto overflow-x-hidden"
              >
                <ScrollTopFade visible={isMainScrolled} />
                <div className="p-4 sm:p-6 md:p-8">
                  <AsyncBoundary variant="page" fallback={<PageSkeleton />}>
                    <Outlet />
                  </AsyncBoundary>
                </div>
              </main>
            </div>
          </div>

          {searchOpen && (
            <React.Suspense fallback={null}>
              <SearchModal isOpen={searchOpen} onClose={handleCloseSearch} />
            </React.Suspense>
          )}
        </div>
      </MainScrollContext.Provider>
    </ToastProvider>
  );
}
