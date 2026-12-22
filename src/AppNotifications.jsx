import { useEffect, useRef, useState } from 'react';
import { Check, CircleAlert, Info, X } from 'lucide-react';
import { confirmationEvent, notificationEvent } from './notifications';

export default function AppNotifications() {
  const [notification, setNotification] = useState(null);
  const [confirmations, setConfirmations] = useState([]);
  const timeoutRef = useRef(null);

  useEffect(() => {
    const handleNotification = (event) => {
      setNotification(event.detail);
      window.clearTimeout(timeoutRef.current);
      timeoutRef.current = window.setTimeout(() => setNotification(null), 4200);
    };
    const handleConfirmation = (event) => {
      setConfirmations((current) => [...current, event.detail]);
    };

    window.addEventListener(notificationEvent, handleNotification);
    window.addEventListener(confirmationEvent, handleConfirmation);
    return () => {
      window.removeEventListener(notificationEvent, handleNotification);
      window.removeEventListener(confirmationEvent, handleConfirmation);
      window.clearTimeout(timeoutRef.current);
    };
  }, []);

  const settleConfirmation = (accepted) => {
    const [current, ...remaining] = confirmations;
    current?.resolve(accepted);
    setConfirmations(remaining);
  };

  const confirmation = confirmations[0];
  const toastStyle =
    notification?.type === 'success'
      ? 'border-emerald-200 bg-white text-emerald-950'
      : notification?.type === 'error'
        ? 'border-rose-200 bg-white text-rose-950'
        : 'border-slate-200 bg-white text-slate-900';

  return (
    <>
      {notification && (
        <div
          className="pointer-events-none fixed inset-0 z-[100] flex items-center justify-center p-4"
          role={notification.type === 'error' ? 'alert' : 'status'}
          aria-live={notification.type === 'error' ? 'assertive' : 'polite'}
        >
          <div className={`pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-2xl border p-4 shadow-2xl animate-[hisaba-pop-in_180ms_ease-out] ${toastStyle}`}>
            <span className="mt-0.5 shrink-0">
              {notification.type === 'success' ? (
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                  <Check size={20} className="hisaba-checkmark" />
                </span>
              ) : notification.type === 'error' ? (
                <CircleAlert size={20} className="text-rose-600" />
              ) : (
                <Info size={20} className="text-[#01a684]" />
              )}
            </span>
            <p className="min-w-0 flex-1 whitespace-pre-line text-sm font-medium leading-relaxed">
              {notification.message}
            </p>
            <button
              type="button"
              onClick={() => setNotification(null)}
              className="rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              aria-label="Tutup notifikasi"
            >
              <X size={16} />
            </button>
          </div>
        </div>
      )}

      {confirmation && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-sm">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="app-confirmation-title"
            className="w-full max-w-sm rounded-3xl border border-slate-100 bg-white p-6 text-center shadow-2xl animate-[hisaba-pop-in_180ms_ease-out]"
          >
            <span className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-amber-50 text-amber-600">
              <CircleAlert size={24} />
            </span>
            <h2 id="app-confirmation-title" className="text-base font-bold text-[#181b2b]">
              Konfirmasi
            </h2>
            <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-600">
              {confirmation.message}
            </p>
            <div className="mt-6 flex gap-2">
              <button
                type="button"
                onClick={() => settleConfirmation(false)}
                className="flex-1 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                {confirmation.cancelLabel}
              </button>
              <button
                type="button"
                onClick={() => settleConfirmation(true)}
                className="flex-1 rounded-xl bg-[#01a684] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#008769]"
              >
                {confirmation.confirmLabel}
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
