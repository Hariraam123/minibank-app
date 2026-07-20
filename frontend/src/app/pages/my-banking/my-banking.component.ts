import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { forkJoin, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { AuthService } from '../../services/auth.service';
import { BankService } from '../../services/bank.service';
import { Transaction, UserSummary } from '../../models/models';

@Component({
  selector: 'app-my-banking',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './my-banking.component.html',
})
export class MyBankingComponent implements OnInit {
  private auth = inject(AuthService);
  private svc = inject(BankService);

  loading = true;
  summary: UserSummary | null = null;
  activity: Transaction[] = [];

  get displayName() { return this.auth.current?.name ?? ''; }

  ngOnInit() {
    const userId = this.auth.current?.userId;
    if (!userId) { this.loading = false; return; }

    this.svc.getUserSummary(userId).subscribe(summary => {
      this.summary = summary;

      if (summary.accounts.length === 0) {
        this.loading = false;
        return;
      }

      forkJoin(
        summary.accounts.map(a =>
          this.svc.getAccountTransactions(a.id).pipe(catchError(() => of([] as Transaction[])))
        )
      ).pipe(
        map(lists => lists.flat().sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).slice(0, 10))
      ).subscribe(tx => {
        this.activity = tx;
        this.loading = false;
      });
    });
  }

  fmt(n: number) {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n);
  }

  accountLabel(accountId: number) {
    const acc = this.summary?.accounts.find(a => a.id === accountId);
    return acc ? acc.accountNumber : `#${accountId}`;
  }

  txClass(type: string) {
    return type === 'deposit' || type === 'transfer_in' ? 'amount-pos' : 'amount-neg';
  }

  txSign(type: string) { return type === 'deposit' || type === 'transfer_in' ? '+' : '-'; }

  txLabel(type: string) {
    const map: Record<string, string> = { deposit: 'Deposit', withdrawal: 'Withdrawal', transfer_in: 'Transfer In', transfer_out: 'Transfer Out' };
    return map[type] ?? type;
  }

  typeClass(type: string) {
    if (type === 'deposit' || type === 'transfer_in') return 'badge badge-green';
    return 'badge badge-red';
  }

  date(s: string) { return new Date(s).toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }); }
}
