import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink, ActivatedRoute } from '@angular/router';
import { BankService } from '../../services/bank.service';
import { Account, Transaction } from '../../models/models';

@Component({
  selector: 'app-account-detail',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './account-detail.component.html',
})
export class AccountDetailComponent implements OnInit {
  private svc = inject(BankService);
  private route = inject(ActivatedRoute);
  account: Account | null = null;
  transactions: Transaction[] = [];
  loading = true;

  ngOnInit() {
    const id = Number(this.route.snapshot.paramMap.get('id'));
    this.svc.getAccount(id).subscribe(a => { this.account = a; this.checkDone(); });
    this.svc.getAccountTransactions(id).subscribe(t => { this.transactions = [...t].reverse(); this.checkDone(); });
  }

  private done = 0;
  private checkDone() { if (++this.done >= 2) this.loading = false; }

  fmt(n: number) { return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n); }
  date(s: string) { return new Date(s).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' }); }
  statusClass(s: string) { return s === 'active' ? 'badge badge-green' : s === 'frozen' ? 'badge badge-amber' : 'badge badge-muted'; }
  txClass(t: string) { return t === 'deposit' || t === 'transfer_in' ? 'amount-pos' : 'amount-neg'; }
  txSign(t: string) { return t === 'deposit' || t === 'transfer_in' ? '+' : '-'; }
  txLabel(t: string) { const m: Record<string,string> = { deposit: 'Deposit', withdrawal: 'Withdrawal', transfer_in: 'Transfer In', transfer_out: 'Transfer Out' }; return m[t] ?? t; }
  typeClass(t: string) { return t === 'deposit' || t === 'transfer_in' ? 'badge badge-green' : 'badge badge-red'; }
}
