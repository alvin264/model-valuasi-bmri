
import { Component, inject, ElementRef, ViewChild, AfterViewInit, effect } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FinanceService } from './services/finance.service';
import { KpiCardComponent } from './components/kpi-card.component';
import * as d3 from 'd3';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, KpiCardComponent],
  templateUrl: './app.component.html',
  styleUrls: [] 
})
export class AppComponent implements AfterViewInit {
  finance = inject(FinanceService);
  
  @ViewChild('trendChart') trendChartRef!: ElementRef;

  // Using computed properties for easy template access
  market = this.finance.marketData;
  valuation = this.finance.valuation;
  diagnostics = this.finance.diagnostics;
  peers = this.finance.peers;

  constructor() {
    effect(() => {
      if (this.finance.diagnostics().length > 0 && this.trendChartRef) {
        this.renderChart();
      }
    });
  }

  ngAfterViewInit() {
    this.renderChart();
  }

  renderChart() {
    if (!this.trendChartRef) return;
    
    const element = this.trendChartRef.nativeElement;
    d3.select(element).selectAll('*').remove();

    const data = this.finance.diagnostics();
    // Filter out TTM for chart to show annual trend clearly or keep it. 
    // Let's keep TTM but label it distinctly.
    
    const margin = {top: 20, right: 20, bottom: 40, left: 40};
    const width = element.clientWidth - margin.left - margin.right;
    const height = 300 - margin.top - margin.bottom;

    const svg = d3.select(element)
      .append('svg')
      .attr('width', width + margin.left + margin.right)
      .attr('height', height + margin.top + margin.bottom)
      .append('g')
      .attr('transform', `translate(${margin.left},${margin.top})`);

    // X Axis
    const x = d3.scaleBand()
      .range([0, width])
      .domain(data.map(d => d.year))
      .padding(0.2);

    svg.append('g')
      .attr('transform', `translate(0,${height})`)
      .call(d3.axisBottom(x))
      .selectAll('text')
      .style('font-size', '11px')
      .style('fill', '#64748b');

    // Y Axis (ROE)
    const y = d3.scaleLinear()
      .domain([0, 0.3]) // ROE usually 0-30%
      .range([height, 0]);

    svg.append('g')
      .call(d3.axisLeft(y).ticks(5).tickFormat(d => (d.valueOf() * 100).toFixed(0) + '%'))
      .call(g => g.select('.domain').remove())
      .selectAll('text')
      .style('font-size', '11px')
      .style('fill', '#64748b');

    // Add Grid lines
    svg.selectAll('line.grid')
      .data(y.ticks(5))
      .enter()
      .append('line')
      .attr('class', 'grid')
      .attr('x1', 0)
      .attr('x2', width)
      .attr('y1', d => y(d))
      .attr('y2', d => y(d))
      .attr('stroke', '#e2e8f0')
      .attr('stroke-dasharray', '4');

    // Line path for ROE
    const line = d3.line<any>()
      .x(d => (x(d.year) || 0) + x.bandwidth() / 2)
      .y(d => y(d.roe))
      .curve(d3.curveMonotoneX);

    svg.append('path')
      .datum(data)
      .attr('fill', 'none')
      .attr('stroke', '#0f172a') // Dark blue
      .attr('stroke-width', 2)
      .attr('d', line);

    // Dots
    svg.selectAll('circle')
      .data(data)
      .enter()
      .append('circle')
      .attr('cx', d => (x(d.year) || 0) + x.bandwidth() / 2)
      .attr('cy', d => y(d.roe))
      .attr('r', 4)
      .attr('fill', '#0f172a')
      .attr('stroke', '#fff')
      .attr('stroke-width', 2);
      
    // Add labels on dots
    svg.selectAll('text.label')
      .data(data)
      .enter()
      .append('text')
      .attr('x', d => (x(d.year) || 0) + x.bandwidth() / 2)
      .attr('y', d => y(d.roe) - 10)
      .text(d => (d.roe * 100).toFixed(1) + '%')
      .attr('text-anchor', 'middle')
      .style('font-size', '10px')
      .style('fill', '#334155')
      .style('font-weight', 'bold');
  }
}
