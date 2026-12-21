const EXPENSE_TRANSACTION_TYPES = new Set(['keluar', 'pengeluaran', 'expense']);
const INCOME_TRANSACTION_TYPES = new Set(['masuk', 'income', 'penjualan', 'sale', 'sales']);

export const isExpenseTransaction = (transaction) => {
  const type =
    transaction && typeof transaction === 'object' ? transaction.type : transaction;
  return EXPENSE_TRANSACTION_TYPES.has(String(type || '').trim().toLowerCase());
};

export const isIncomeTransaction = (transaction) => {
  const type =
    transaction && typeof transaction === 'object' ? transaction.type : transaction;
  return INCOME_TRANSACTION_TYPES.has(String(type || '').trim().toLowerCase());
};
