import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', redirectTo: 'login', pathMatch: 'full' },
  { path: 'login', loadComponent: () => import('./pages/login/login.component').then(m => m.LoginComponent) },
  { path: 'dashboard', loadComponent: () => import('./pages/dashboard/dashboard.component').then(m => m.DashboardComponent) },
  { path: 'customers', loadComponent: () => import('./pages/customers/customers.component').then(m => m.CustomersComponent) },
  { path: 'customers/:id', loadComponent: () => import('./pages/customer-detail/customer-detail.component').then(m => m.CustomerDetailComponent) },
  { path: 'accounts', loadComponent: () => import('./pages/accounts/accounts.component').then(m => m.AccountsComponent) },
  { path: 'accounts/:id', loadComponent: () => import('./pages/account-detail/account-detail.component').then(m => m.AccountDetailComponent) },
  { path: 'transactions', loadComponent: () => import('./pages/transactions/transactions.component').then(m => m.TransactionsComponent) },
  { path: 'transfer', loadComponent: () => import('./pages/transfer/transfer.component').then(m => m.TransferComponent) },
  { path: '**', redirectTo: 'login' },
];
