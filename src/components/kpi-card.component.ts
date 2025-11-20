
import { Component, input } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-kpi-card',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="bg-white p-4 rounded-lg shadow-sm border border-gray-200 flex flex-col h-full">
      <span class="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">{{ title() }}</span>
      <div class="flex items-end gap-2 mt-auto">
        <span class="text-2xl font-bold text-gray-900">{{ value() }}</span>
        @if (subValue()) {
          <span class="text-sm text-gray-500 mb-1">{{ subValue() }}</span>
        }
      </div>
      @if (description()) {
         <p class="text-xs text-gray-400 mt-2">{{ description() }}</p>
      }
    </div>
  `
})
export class KpiCardComponent {
  title = input.required<string>();
  value = input.required<string>();
  subValue = input<string>();
  description = input<string>();
}
