import { Routes } from '@angular/router';
import { authGuard } from './guards/auth.guard';

export const routes: Routes = [
  { path: '', redirectTo: 'login', pathMatch: 'full' },
  { path: 'login', loadComponent: () => import('./pages/login/login.component').then(m => m.LoginComponent) },
  {
    path: 'my-banking',
    canActivate: [authGuard],
    data: { roles: ['customer'] },
    loadComponent: () => import('./pages/my-banking/my-banking.component').then(m => m.MyBankingComponent),
  },
  {
    path: 'dashboard',
    canActivate: [authGuard],
    data: { roles: ['employee'] },
    loadComponent: () => import('./pages/dashboard/dashboard.component').then(m => m.DashboardComponent),
  },
  {
    path: 'customers',
    canActivate: [authGuard],
    data: { roles: ['employee'] },
    loadComponent: () => import('./pages/customers/customers.component').then(m => m.CustomersComponent),
  },
  {
    path: 'customers/:id',
    canActivate: [authGuard],
    data: { roles: ['employee'] },
    loadComponent: () => import('./pages/customer-detail/customer-detail.component').then(m => m.CustomerDetailComponent),
  },
  {
    path: 'accounts',
    canActivate: [authGuard],
    data: { roles: ['employee'] },
    loadComponent: () => import('./pages/accounts/accounts.component').then(m => m.AccountsComponent),
  },
  {
    path: 'accounts/:id',
    canActivate: [authGuard],
    data: { roles: ['employee'] },
    loadComponent: () => import('./pages/account-detail/account-detail.component').then(m => m.AccountDetailComponent),
  },
  {
    path: 'transactions',
    canActivate: [authGuard],
    data: { roles: ['employee'] },
    loadComponent: () => import('./pages/transactions/transactions.component').then(m => m.TransactionsComponent),
  },
  {
    path: 'transfer',
    canActivate: [authGuard],
    data: { roles: ['employee'] },
    loadComponent: () => import('./pages/transfer/transfer.component').then(m => m.TransferComponent),
  },
  { path: '**', redirectTo: 'login' },
];
