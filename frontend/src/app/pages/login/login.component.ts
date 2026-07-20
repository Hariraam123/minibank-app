import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { BankService } from '../../services/bank.service';
import { LogoMarkComponent } from '../../shared/logo-mark.component';

const CUSTOMER_EMAIL = 'alice.morgan@example.com';
const CUSTOMER_PASSWORD = 'password123';
const EMPLOYEE_EMAIL = 'admin@minibank.com';
const EMPLOYEE_PASSWORD = 'admin123';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, FormsModule, LogoMarkComponent],
  templateUrl: './login.component.html',
  styleUrl: './login.component.css',
})
export class LoginComponent {
  private router = inject(Router);
  private auth = inject(AuthService);
  private bank = inject(BankService);

  role: 'customer' | 'employee' = 'customer';
  email = '';
  password = '';
  error = '';
  submitting = false;

  get demoEmail() { return this.role === 'customer' ? CUSTOMER_EMAIL : EMPLOYEE_EMAIL; }
  get demoPassword() { return this.role === 'customer' ? CUSTOMER_PASSWORD : EMPLOYEE_PASSWORD; }

  useDemoCredentials() {
    this.email = this.demoEmail;
    this.password = this.demoPassword;
    this.error = '';
  }

  onSubmit() {
    this.error = '';

    if (this.email !== this.demoEmail || this.password !== this.demoPassword) {
      this.error = 'Invalid email or password for the selected sign-in type.';
      return;
    }

    if (this.role === 'employee') {
      this.auth.login({ name: 'Admin User', initials: 'AU', role: 'employee', userId: null });
      this.router.navigate(['/dashboard']);
      return;
    }

    // Resolve the real backend user id for the demo customer via the live API,
    // rather than hardcoding it, so the personal dashboard's data calls (and
    // the logs behind them) reflect an actual end-to-end lookup.
    this.submitting = true;
    this.bank.getUsers().subscribe({
      next: (users) => {
        const match = users.find(u => u.email.toLowerCase() === CUSTOMER_EMAIL);
        this.submitting = false;
        if (!match) {
          this.error = 'Demo customer account not found in the API.';
          return;
        }
        const initials = (match.firstName[0] + match.lastName[0]).toUpperCase();
        this.auth.login({ name: `${match.firstName} ${match.lastName}`, initials, role: 'customer', userId: match.id });
        this.router.navigate(['/my-banking']);
      },
      error: () => {
        this.submitting = false;
        this.error = 'Could not reach the API to sign in. Please try again.';
      },
    });
  }
}
