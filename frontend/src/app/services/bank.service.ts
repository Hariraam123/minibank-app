import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import {
  User, Account, Transaction, TransactionWithAccount,
  UserSummary, DashboardSummary, TransferResult, LoginResult
} from '../models/models';

@Injectable({ providedIn: 'root' })
export class BankService {
  private http = inject(HttpClient);
  private base = '/api';

  // Auth
  login(data: { email: string; password: string; role: 'customer' | 'employee' }): Observable<LoginResult> {
    return this.http.post<LoginResult>(`${this.base}/auth/login`, data);
  }

  // Users
  getUsers(): Observable<User[]> { return this.http.get<User[]>(`${this.base}/users`); }
  getUser(id: number): Observable<User> { return this.http.get<User>(`${this.base}/users/${id}`); }
  createUser(data: Omit<User, 'id' | 'createdAt'>): Observable<User> { return this.http.post<User>(`${this.base}/users`, data); }
  getUserAccounts(id: number): Observable<Account[]> { return this.http.get<Account[]>(`${this.base}/users/${id}/accounts`); }
  getUserSummary(id: number): Observable<UserSummary> { return this.http.get<UserSummary>(`${this.base}/users/${id}/summary`); }

  // Accounts
  getAccounts(): Observable<Account[]> { return this.http.get<Account[]>(`${this.base}/accounts`); }
  getAccount(id: number): Observable<Account> { return this.http.get<Account>(`${this.base}/accounts/${id}`); }
  createAccount(data: { userId: number; accountType: string; initialDeposit?: number }): Observable<Account> {
    return this.http.post<Account>(`${this.base}/accounts`, data);
  }
  getAccountTransactions(id: number): Observable<Transaction[]> {
    return this.http.get<Transaction[]>(`${this.base}/accounts/${id}/transactions`);
  }

  // Transactions
  getTransactions(limit = 50, offset = 0): Observable<Transaction[]> {
    return this.http.get<Transaction[]>(`${this.base}/transactions?limit=${limit}&offset=${offset}`);
  }
  deposit(data: { accountId: number; amount: number; description: string }): Observable<Transaction> {
    return this.http.post<Transaction>(`${this.base}/transactions/deposit`, data);
  }
  withdraw(data: { accountId: number; amount: number; description: string }): Observable<Transaction> {
    return this.http.post<Transaction>(`${this.base}/transactions/withdraw`, data);
  }
  transfer(data: { fromAccountId: number; toAccountId: number; amount: number; description: string }): Observable<TransferResult> {
    return this.http.post<TransferResult>(`${this.base}/transactions/transfer`, data);
  }

  // Dashboard
  getDashboardSummary(): Observable<DashboardSummary> { return this.http.get<DashboardSummary>(`${this.base}/dashboard/summary`); }
  getRecentActivity(limit = 10): Observable<TransactionWithAccount[]> {
    return this.http.get<TransactionWithAccount[]>(`${this.base}/dashboard/recent-activity?limit=${limit}`);
  }
}
