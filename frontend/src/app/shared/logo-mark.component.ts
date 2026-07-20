import { Component, Input } from '@angular/core';

@Component({
  selector: 'app-logo-mark',
  standalone: true,
  template: `
    <svg [attr.width]="size" [attr.height]="size" viewBox="0 0 100 100" fill="none">
      <circle cx="50" cy="50" r="48" [attr.fill]="background ? '#152a4e' : 'none'" />
      <path d="M27 52 C27 68 37 76 50 76 C63 76 73 68 73 52 Z" fill="#fff" />
      <ellipse cx="50" cy="52" rx="23" ry="5" fill="#fff" />
      <path d="M50 52 C50 42 50 36 50 28" stroke="#22c55e" stroke-width="4" stroke-linecap="round" />
      <path d="M50 40 C39 38 33 29 39 22 C48 25 50 34 50 40 Z" fill="#22c55e" />
      <path d="M50 40 C61 38 67 29 61 22 C52 25 50 34 50 40 Z" fill="#16a34a" />
    </svg>
  `,
})
export class LogoMarkComponent {
  @Input() size = 20;
  /** Whether to render the navy circle backdrop — needed for contrast on
   * white surfaces (e.g. the login card), but omitted on already-blue
   * surfaces (sidebar, hero) where the dark circle just reads as a
   * low-contrast smudge instead of a clean badge. */
  @Input() background = true;
}
