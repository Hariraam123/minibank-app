import { Injectable } from '@angular/core';

export interface CurrentUser {
  name: string;
  initials: string;
  role: 'customer' | 'employee';
  userId: number | null;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  current: CurrentUser | null = null;

  login(user: CurrentUser) {
    this.current = user;
  }

  logout() {
    this.current = null;
  }
}
