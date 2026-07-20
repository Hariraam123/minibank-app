import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { BankService } from '../../services/bank.service';
import { LogoMarkComponent } from '../../shared/logo-mark.component';

// Known seed values (see database/azure-sql/seed.sql) — used only to
// pre-fill the "use demo credentials" convenience button. Actual
// verification happens server-side against dbo.users / dbo.employees.
const DEMO_CUSTOMER_EMAIL = 'alice.morgan@example.com';
const DEMO_CUSTOMER_PASSWORD = 'password123';
const DEMO_EMPLOYEE_EMAIL = 'admin@minibank.com';
const DEMO_EMPLOYEE_PASSWORD = 'admin123';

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

  get demoEmail() { return this.role === 'customer' ? DEMO_CUSTOMER_EMAIL : DEMO_EMPLOYEE_EMAIL; }
  get demoPassword() { return this.role === 'customer' ? DEMO_CUSTOMER_PASSWORD : DEMO_EMPLOYEE_PASSWORD; }

  useDemoCredentials() {
    this.email = this.demoEmail;
    this.password = this.demoPassword;
    this.error = '';
  }

  onSubmit() {
    this.error = '';
    this.submitting = true;

    this.bank.login({ email: this.email, password: this.password, role: this.role }).subscribe({
      next: (result) => {
        this.submitting = false;
        const initials = (result.firstName[0] + result.lastName[0]).toUpperCase();
        this.auth.login({ name: `${result.firstName} ${result.lastName}`, initials, role: result.role, userId: result.id });
        this.router.navigate([result.role === 'customer' ? '/my-banking' : '/dashboard']);
      },
      error: (err) => {
        this.submitting = false;
        this.error = err.status === 401
          ? 'Invalid email or password for the selected sign-in type.'
          : 'Could not reach the API to sign in. Please try again.';
      },
    });
  }
}
