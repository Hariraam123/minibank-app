import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { BankService } from '../../services/bank.service';
import { Transaction } from '../../models/models';

@Component({
  selector: 'app-transactions',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './transactions.component.html',
})
export class TransactionsComponent implements OnInit {
  private svc = inject(BankService);
  transactions: Transaction[] = [];
  loading = true;
  limit = 50;
  offset = 0;

  ngOnInit() { this.load(); }

  load() {
    this.loading = true;
    this.svc.getTransactions(this.limit, this.offset).subscribe({
      next: t => { this.transactions = t; this.loading = false; },
      error: () => this.loading = false
    });
  }

  fmt(n: number) { return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n); }
  date(s: string) { return new Date(s).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' }); }
  txClass(t: string) { return t === 'deposit' || t === 'transfer_in' ? 'amount-pos' : 'amount-neg'; }
  txSign(t: string) { return t === 'deposit' || t === 'transfer_in' ? '+' : '-'; }
  txLabel(t: string) { const m: Record<string,string> = { deposit: 'Deposit', withdrawal: 'Withdrawal', transfer_in: 'Transfer In', transfer_out: 'Transfer Out' }; return m[t] ?? t; }
  typeClass(t: string) { return t === 'deposit' || t === 'transfer_in' ? 'badge badge-green' : 'badge badge-red'; }
}
