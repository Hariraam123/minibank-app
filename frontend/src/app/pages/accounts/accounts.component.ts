import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { BankService } from '../../services/bank.service';
import { Account, User } from '../../models/models';

@Component({
  selector: 'app-accounts',
  standalone: true,
  imports: [CommonModule, RouterLink, FormsModule],
  templateUrl: './accounts.component.html',
})
export class AccountsComponent implements OnInit {
  private svc = inject(BankService);
  all: Account[] = [];
  filtered: Account[] = [];
  users: User[] = [];
  loading = true;
  filter = 'all';
  showForm = false;
  saving = false;
  error = '';
  form = { userId: '', accountType: 'checking', initialDeposit: '' };

  ngOnInit() {
    this.svc.getAccounts().subscribe(a => { this.all = a; this.applyFilter(); this.checkDone(); });
    this.svc.getUsers().subscribe(u => { this.users = u; this.checkDone(); });
  }

  private done = 0;
  private checkDone() { if (++this.done >= 2) this.loading = false; }

  applyFilter() {
    this.filtered = this.filter === 'all' ? [...this.all] : this.all.filter(a => a.accountType === this.filter);
  }

  setFilter(f: string) { this.filter = f; this.applyFilter(); }

  save() {
    if (!this.form.userId) { this.error = 'Please select a customer.'; return; }
    this.saving = true; this.error = '';
    this.svc.createAccount({
      userId: Number(this.form.userId),
      accountType: this.form.accountType,
      initialDeposit: this.form.initialDeposit ? Number(this.form.initialDeposit) : 0,
    }).subscribe({
      next: () => { this.saving = false; this.showForm = false; this.form = { userId: '', accountType: 'checking', initialDeposit: '' }; this.loading = true; this.done = 0; this.ngOnInit(); },
      error: (e) => { this.saving = false; this.error = e.error?.error ?? 'Failed to create account.'; }
    });
  }

  fmt(n: number) { return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n); }
  date(s: string) { return new Date(s).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); }
  statusClass(s: string) { return s === 'active' ? 'badge badge-green' : s === 'frozen' ? 'badge badge-amber' : 'badge badge-muted'; }
  userName(userId: number) { const u = this.users.find(u => u.id === userId); return u ? `${u.firstName} ${u.lastName}` : '—'; }
}
