import { Component, Input } from '@angular/core';

@Component({
  selector: 'app-logo-mark',
  standalone: true,
  template: `
    <svg [attr.width]="size" [attr.height]="size" viewBox="0 0 100 100" fill="none">
      <defs>
        <linearGradient id="lm-bowl" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#3b82f6" />
          <stop offset="1" stop-color="#1d4ed8" />
        </linearGradient>
        <linearGradient id="lm-leaf-l" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stop-color="#16a34a" />
          <stop offset="1" stop-color="#4ade80" />
        </linearGradient>
        <linearGradient id="lm-leaf-r" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stop-color="#15803d" />
          <stop offset="1" stop-color="#22c55e" />
        </linearGradient>
      </defs>

      <path d="M50 60 C30 55 22 35 32 18 C48 24 54 45 50 60 Z" fill="url(#lm-leaf-l)" />
      <path d="M50 58 C42 48 36 34 34 22" stroke="rgba(255,255,255,.45)" stroke-width="1.5" stroke-linecap="round" />

      <path d="M50 60 C70 55 78 35 68 18 C52 24 46 45 50 60 Z" fill="url(#lm-leaf-r)" />
      <path d="M50 58 C58 48 64 34 66 22" stroke="rgba(255,255,255,.45)" stroke-width="1.5" stroke-linecap="round" />

      <path d="M18 58 C18 74 32 83 50 83 C68 83 82 74 82 58 Z" [attr.fill]="onDark ? '#fff' : 'url(#lm-bowl)'" />
      <ellipse cx="50" cy="58" rx="32" ry="6" [attr.fill]="onDark ? '#fff' : 'url(#lm-bowl)'" />
    </svg>
  `,
})
export class LogoMarkComponent {
  @Input() size = 20;
  /** Use a white bowl instead of the blue gradient when placed on an
   * already-blue surface (sidebar, hero) — a blue bowl there has too little
   * contrast against the background and disappears. */
  @Input() onDark = false;
}
