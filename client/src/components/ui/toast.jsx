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
              t.variant === 'success' && 'bg-[#161f1c] border-emerald-500/40 text-emerald-200',
              t.variant === 'destructive' && 'bg-[#221518] border-red-500/40 text-red-200',
              t.variant === 'default' && 'bg-[#1a1c23] border-[#2e3343] text-slate-200'
            )}
          >
            {t.variant === 'success' && <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />}
            {t.variant === 'destructive' && <AlertCircle className="h-5 w-5 text-red-400 shrink-0 mt-0.5" />}
            {t.variant === 'default' && <Info className="h-5 w-5 text-blue-400 shrink-0 mt-0.5" />}

            <div className="flex-1">
              <h5 className="text-xs font-semibold">{t.title}</h5>
              {t.description && <p className="text-xs opacity-90 mt-0.5">{t.description}</p>}
            </div>

            <button
              onClick={() => removeToast(t.id)}
              className="opacity-70 hover:opacity-100 transition-opacity p-0.5 text-slate-400 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = React.useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return context;
}
