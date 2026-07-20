import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';

const DEMO_EMAIL = 'alice.morgan@example.com';
const DEMO_PASSWORD = 'password123';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './login.component.html',
  styleUrl: './login.component.css',
})
export class LoginComponent {
  constructor(private router: Router) {}

  role: 'customer' | 'employee' = 'customer';
  email = '';
  password = '';
  error = '';

  useDemoCredentials() {
    this.email = DEMO_EMAIL;
    this.password = DEMO_PASSWORD;
    this.error = '';
  }

  onSubmit() {
    if (this.email === DEMO_EMAIL && this.password === DEMO_PASSWORD) {
      this.error = '';
      this.router.navigate(['/dashboard']);
      return;
    }
    this.error = 'Invalid email or password.';
  }
}
