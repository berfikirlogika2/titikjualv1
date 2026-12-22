export const DEFAULT_PAYMENT_METHODS = {
  tunai: true,
  qris: true,
  transfer: true,
  debitKredit: false,
  tempo: false,
};

const PAYMENT_METHOD_OPTIONS = [
  { settingId: 'tunai', id: 'Cash', label: 'Cash' },
  { settingId: 'qris', id: 'QRIS', label: 'QRIS' },
  { settingId: 'transfer', id: 'Transfer', label: 'Transfer' },
  { settingId: 'debitKredit', id: 'Debit / Kredit', label: 'Debit / Kredit' },
  { settingId: 'tempo', id: 'Tempo / Kasbon', label: 'Tempo / Kasbon' },
];

export function resolveBusinessMode(settings) {
  const savedMode = String(settings?.business_mode || '').trim().toLowerCase();
  if (['fnb', 'jasa', 'retail'].includes(savedMode)) return savedMode;

  const category = String(settings?.kategori_bisnis || '').trim().toLowerCase();
  if (/retail|toko|fashion|pakaian/.test(category)) return 'retail';
  if (/jasa|service|laundry|cuci|bengkel|barber|salon|carwash|bikewash/.test(category)) {
    return 'jasa';
  }
  return 'fnb';
}

export function getEnabledPaymentMethods(settings) {
  const configuredMethods = settings?.payment_methods;
  const methods =
    configuredMethods && typeof configuredMethods === 'object'
      ? { ...DEFAULT_PAYMENT_METHODS, ...configuredMethods }
      : DEFAULT_PAYMENT_METHODS;

  const configuredOrder =
    configuredMethods && typeof configuredMethods === 'object'
      ? Object.keys(configuredMethods)
      : Object.keys(DEFAULT_PAYMENT_METHODS);

  return PAYMENT_METHOD_OPTIONS.filter((method) => methods[method.settingId] === true).sort(
    (first, second) => {
      const firstOrder = configuredOrder.indexOf(first.settingId);
      const secondOrder = configuredOrder.indexOf(second.settingId);
      return (firstOrder < 0 ? configuredOrder.length : firstOrder) -
        (secondOrder < 0 ? configuredOrder.length : secondOrder);
    }
  );
}
