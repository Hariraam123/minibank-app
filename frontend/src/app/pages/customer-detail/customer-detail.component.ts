import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink, ActivatedRoute } from '@angular/router';
import { BankService } from '../../services/bank.service';
import { User, UserSummary } from '../../models/models';

@Component({
  selector: 'app-customer-detail',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './customer-detail.component.html',
})
export class CustomerDetailComponent implements OnInit {
  private svc = inject(BankService);
  private route = inject(ActivatedRoute);
  user: User | null = null;
  summary: UserSummary | null = null;
  loading = true;

  ngOnInit() {
    const id = Number(this.route.snapshot.paramMap.get('id'));
    this.svc.getUser(id).subscribe(u => { this.user = u; this.checkDone(); });
    this.svc.getUserSummary(id).subscribe(s => { this.summary = s; this.checkDone(); });
  }

  private done = 0;
  private checkDone() { if (++this.done >= 2) this.loading = false; }

  fmt(n: number) { return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n); }
  date(s: string) { return new Date(s).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }); }
  statusClass(s: string) { return s === 'active' ? 'badge badge-green' : s === 'frozen' ? 'badge badge-amber' : 'badge badge-muted'; }
  typeLabel(t: string) { return t === 'checking' ? 'Checking' : 'Savings'; }
}
