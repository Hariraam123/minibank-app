import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { BankService } from '../../services/bank.service';
import { DashboardSummary, TransactionWithAccount } from '../../models/models';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './dashboard.component.html',
})
export class DashboardComponent implements OnInit {
  private svc = inject(BankService);
  summary: DashboardSummary | null = null;
  activity: TransactionWithAccount[] = [];
  loading = true;

  ngOnInit() {
    this.svc.getDashboardSummary().subscribe(s => { this.summary = s; this.checkDone(); });
    this.svc.getRecentActivity(12).subscribe(a => { this.activity = a; this.checkDone(); });
  }

  private done = 0;
  private checkDone() { if (++this.done >= 2) this.loading = false; }

  fmt(n: number) {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n);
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
