'use client';
import { createContext, useContext, useState, useCallback, useMemo, memo } from 'react';
import { CheckCircle, XCircle, AlertTriangle, Info, X } from 'lucide-react';

/**
 * @typedef {'success'|'error'|'warning'|'info'} ToastType
 * @typedef {{ id: number, message: string, type: ToastType }} ToastItem
 * @typedef {{ addToast: (message: string, type?: ToastType, duration?: number) => void }} ToastContextValue
 * @typedef {{ children: import('react').ReactNode }} ToastProviderProps
 * @typedef {{ toast: ToastItem, onRemove: (id: number) => void }} ToastRowProps
 */

/** @type {import('react').Context<ToastContextValue>} */
const ToastContext = createContext({ addToast: () => {} });

/**
 * @param {ToastRowProps} props
 */
const ToastRow = memo(function ToastRow({ toast, onRemove, icons }) {
  return (
    <div className={`toast toast-${toast.type}`}>
      {icons[toast.type]}
      <span className="toast-message">{toast.message}</span>
      <button onClick={() => onRemove(toast.id)} style={{ marginLeft: 'auto', color: 'var(--text-muted)', background: 'none', border: 'none', cursor: 'pointer', padding: '2px' }}>
        <X size={14} />
      </button>
    </div>
  );
});

/**
 * @param {ToastProviderProps} props
 */
export function ToastProvider({ children }) {
  /** @type {[ToastItem[], import('react').Dispatch<import('react').SetStateAction<ToastItem[]>>]} */
  const [toasts, setToasts] = useState([]);

  const addToast = useCallback((message, type = 'success', duration = 4000) => {
    const id = Date.now() + Math.random();
    setToasts(prev => [...prev, { id, message, type }]);
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), duration);
  }, []);

  const remove = useCallback((id) => setToasts(prev => prev.filter(t => t.id !== id)), []);

  const icons = useMemo(() => ({
    success: <CheckCircle size={18} color="var(--success)" />,
    error: <XCircle size={18} color="var(--danger)" />,
    warning: <AlertTriangle size={18} color="var(--warning)" />,
    info: <Info size={18} color="var(--primary)" />,
  }), []);

  const value = useMemo(() => ({ addToast }), [addToast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toast-container">
        {toasts.map(t => (
          <ToastRow key={t.id} toast={t} onRemove={remove} icons={icons} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
