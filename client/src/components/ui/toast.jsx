import * as React from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';
import { cn } from '../../lib/utils.js';

const ToastContext = React.createContext({
  toast: () => {},
  showSuccess: () => {},
  showError: () => {}
});

export function ToastProvider({ children }) {
  const [toasts, setToasts] = React.useState([]);

  const addToast = React.useCallback(({ title, description, variant = 'default', duration = 3000 }) => {
    const id = Math.random().toString(36).slice(2, 9);
    setToasts((prev) => [...prev, { id, title, description, variant }]);

    if (duration > 0) {
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, duration);
    }
  }, []);

  const removeToast = React.useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showSuccess = React.useCallback((title, description) => {
    addToast({ title, description, variant: 'success' });
  }, [addToast]);

  const showError = React.useCallback((title, description) => {
    addToast({ title, description, variant: 'destructive', duration: 4500 });
  }, [addToast]);

  return (
    <ToastContext.Provider value={{ toast: addToast, showSuccess, showError }}>
      {children}
      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={cn(
              'pointer-events-auto flex items-start gap-3 rounded-lg border p-3.5 shadow-xl transition-all duration-200 animate-in slide-in-from-bottom-3',
              t.variant === 'success' && 'bg-[#e6f4ea] border-[#ceead6] text-[#137333]',
              t.variant === 'destructive' && 'bg-[#fce8e6] border-[#fad2cf] text-[#c5221f]',
              t.variant === 'default' && 'bg-white border-[#dadce0] text-slate-800 shadow-md'
            )}
          >
            {t.variant === 'success' && <CheckCircle2 className="h-5 w-5 text-[#137333] shrink-0 mt-0.5" />}
            {t.variant === 'destructive' && <AlertCircle className="h-5 w-5 text-[#c5221f] shrink-0 mt-0.5" />}
            {t.variant === 'default' && <Info className="h-5 w-5 text-[#1a73e8] shrink-0 mt-0.5" />}

            <div className="flex-1">
              <h5 className="text-xs font-semibold">{t.title}</h5>
              {t.description && <p className="text-xs opacity-90 mt-0.5">{t.description}</p>}
            </div>

            <button
              onClick={() => removeToast(t.id)}
              className="text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return React.useContext(ToastContext);
}
