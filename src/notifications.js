const notificationEvent = 'hisaba:notification';
const confirmationEvent = 'hisaba:confirmation';

const inferType = (message) => {
  const normalized = message.toLowerCase();
  if (/gagal|error|tidak|belum|salah|wajib|invalid|harus|kurang/.test(normalized)) return 'error';
  if (/berhasil|tersimpan|diperbarui|ditambahkan|dihapus|sukses/.test(normalized)) return 'success';
  return 'info';
};

export function notify(message, type) {
  if (typeof window === 'undefined') return;
  const text = String(message ?? '');
  window.dispatchEvent(
    new CustomEvent(notificationEvent, {
      detail: { message: text, type: type || inferType(text) },
    }),
  );
}

export function confirmDialog(message, options = {}) {
  if (typeof window === 'undefined') return Promise.resolve(false);
  return new Promise((resolve) => {
    window.dispatchEvent(
      new CustomEvent(confirmationEvent, {
        detail: {
          message: String(message ?? ''),
          confirmLabel: options.confirmLabel || 'Ya, lanjutkan',
          cancelLabel: options.cancelLabel || 'Batal',
          resolve,
        },
      }),
    );
  });
}

export async function getEdgeFunctionErrorMessage(error) {
  const response = error?.context;
  if (!response || typeof response.clone !== 'function') return null;

  try {
    const body = await response.clone().json();
    const message = [body?.error, body?.message, body?.details, body?.hint]
      .filter((value) => typeof value === 'string' && value.trim())
      .filter((value, index, values) => values.indexOf(value) === index)
      .join('\n');
    return message || null;
  } catch {
    return null;
  }
}

export { confirmationEvent, notificationEvent };
