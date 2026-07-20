import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { BankService } from '../../services/bank.service';
import { User } from '../../models/models';

@Component({
  selector: 'app-customers',
  standalone: true,
  imports: [CommonModule, RouterLink, FormsModule],
  templateUrl: './customers.component.html',
})
export class CustomersComponent implements OnInit {
  private svc = inject(BankService);
  users: User[] = [];
  filtered: User[] = [];
  loading = true;
  query = '';
  showForm = false;
  saving = false;
  error = '';
  form = { firstName: '', lastName: '', email: '', phone: '', address: '' };

  ngOnInit() {
    this.load();
  }

  load() {
    this.loading = true;
    this.svc.getUsers().subscribe({ next: u => { this.users = u; this.filter(); this.loading = false; }, error: () => this.loading = false });
  }

  filter() {
    const q = this.query.toLowerCase();
    this.filtered = q ? this.users.filter(u =>
      `${u.firstName} ${u.lastName} ${u.email}`.toLowerCase().includes(q)
    ) : [...this.users];
  }

  save() {
    if (!this.form.firstName || !this.form.lastName || !this.form.email) { this.error = 'First name, last name and email are required.'; return; }
    this.saving = true; this.error = '';
    this.svc.createUser(this.form).subscribe({
      next: () => { this.saving = false; this.showForm = false; this.form = { firstName: '', lastName: '', email: '', phone: '', address: '' }; this.load(); },
      error: (e) => { this.saving = false; this.error = e.error?.error ?? 'Failed to create customer.'; }
    });
  }

  date(s: string) { return new Date(s).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }); }
}
