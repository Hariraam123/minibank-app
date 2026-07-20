export interface User {
  id: number;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  address: string;
  createdAt: string;
}

export interface Account {
  id: number;
  userId: number;
  accountNumber: string;
  accountType: 'checking' | 'savings';
  balance: number;
  status: 'active' | 'frozen' | 'closed';
  createdAt: string;
}

export interface Transaction {
  id: number;
  accountId: number;
  relatedAccountId: number | null;
  type: 'deposit' | 'withdrawal' | 'transfer_in' | 'transfer_out';
  amount: number;
  balanceAfter: number;
  description: string;
  createdAt: string;
}

export interface TransactionWithAccount extends Transaction {
  accountNumber: string;
  accountType: 'checking' | 'savings';
  userName: string;
}

export interface UserSummary {
  userId: number;
  totalBalance: number;
  accountCount: number;
  totalDeposits: number;
  totalWithdrawals: number;
  accounts: Account[];
}

export interface DashboardSummary {
  totalCustomers: number;
  totalAccounts: number;
  totalDepositsToday: number;
  totalWithdrawalsToday: number;
  totalTransactionsToday: number;
  totalBalance: number;
  checkingBalance: number;
  savingsBalance: number;
}

export interface LoginResult {
  id: number;
  firstName: string;
  lastName: string;
  email: string;
  role: 'customer' | 'employee';
}

export interface TransferResult {
  debitTransaction: Transaction;
  creditTransaction: Transaction;
}
