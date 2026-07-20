import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { BankService } from '../../services/bank.service';
import { Account } from '../../models/models';

type Tab = 'transfer' | 'deposit' | 'withdraw';

@Component({
  selector: 'app-transfer',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './transfer.component.html',
})
export class TransferComponent implements OnInit {
  private svc = inject(BankService);
  accounts: Account[] = [];
  loading = true;
  tab: Tab = 'transfer';
  saving = false;
  success = '';
  error = '';

  transfer = { fromAccountId: '', toAccountId: '', amount: '', description: '' };
  deposit  = { accountId: '', amount: '', description: '' };
  withdraw = { accountId: '', amount: '', description: '' };

  ngOnInit() {
    this.svc.getAccounts().subscribe({ next: a => { this.accounts = a.filter(ac => ac.status === 'active'); this.loading = false; }, error: () => this.loading = false });
  }

  setTab(t: Tab) { this.tab = t; this.error = ''; this.success = ''; }

  activeAccounts() { return this.accounts; }
  fmt(n: number) { return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n); }
  label(a: Account) { return `${a.accountNumber} (${a.accountType}) — ${this.fmt(a.balance)}`; }

  doTransfer() {
    if (!this.transfer.fromAccountId || !this.transfer.toAccountId || !this.transfer.amount || !this.transfer.description) { this.error = 'All fields are required.'; return; }
    if (this.transfer.fromAccountId === this.transfer.toAccountId) { this.error = 'Source and destination must differ.'; return; }
    this.saving = true; this.error = ''; this.success = '';
    this.svc.transfer({
      fromAccountId: Number(this.transfer.fromAccountId),
      toAccountId: Number(this.transfer.toAccountId),
      amount: Number(this.transfer.amount),
      description: this.transfer.description,
    }).subscribe({
      next: () => { this.saving = false; this.success = 'Transfer completed successfully.'; this.transfer = { fromAccountId: '', toAccountId: '', amount: '', description: '' }; this.reload(); },
      error: (e) => { this.saving = false; this.error = e.error?.error ?? 'Transfer failed.'; }
    });
  }

  doDeposit() {
    if (!this.deposit.accountId || !this.deposit.amount || !this.deposit.description) { this.error = 'All fields are required.'; return; }
    this.saving = true; this.error = ''; this.success = '';
    this.svc.deposit({ accountId: Number(this.deposit.accountId), amount: Number(this.deposit.amount), description: this.deposit.description }).subscribe({
      next: () => { this.saving = false; this.success = 'Deposit successful.'; this.deposit = { accountId: '', amount: '', description: '' }; this.reload(); },
      error: (e) => { this.saving = false; this.error = e.error?.error ?? 'Deposit failed.'; }
    });
  }

  doWithdraw() {
    if (!this.withdraw.accountId || !this.withdraw.amount || !this.withdraw.description) { this.error = 'All fields are required.'; return; }
    this.saving = true; this.error = ''; this.success = '';
    this.svc.withdraw({ accountId: Number(this.withdraw.accountId), amount: Number(this.withdraw.amount), description: this.withdraw.description }).subscribe({
      next: () => { this.saving = false; this.success = 'Withdrawal successful.'; this.withdraw = { accountId: '', amount: '', description: '' }; this.reload(); },
      error: (e) => { this.saving = false; this.error = e.error?.error ?? 'Withdrawal failed.'; }
    });
  }

  private reload() { this.svc.getAccounts().subscribe(a => this.accounts = a.filter(ac => ac.status === 'active')); }
}
