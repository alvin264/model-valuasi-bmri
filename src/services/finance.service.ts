
import { Injectable, signal, computed } from '@angular/core';
import { PEERS_CSV, MARKET_DATA_CSV, FINANCIALS_CSV } from './data';

// --- Interfaces ---
export interface PeerData {
  ticker: string;
  price: number;
  pbv: number;
  per: number;
  roe: number;
}

export interface MarketData {
  ticker: string;
  currentPrice: number;
  sharesOutstanding: number;
  riskFreeRate: number;
  equityRiskPremium: number;
  beta: number;
  taxRate: number;
  costOfDebt: number;
}

export interface FinancialMetric {
  name: string;
  values: { [year: string]: number };
}

export interface DiagnosticMetric {
  year: string;
  nim: number;
  coc: number; // Cost of Credit
  cir: number; // Cost to Income
  roe: number;
}

export interface ValuationResult {
  ke: number;
  impliedSharePriceER: number; // Excess Return Model
  impliedSharePriceRelative: number;
  upsideER: number;
  upsideRelative: number;
  fairValue: number; // Weighted average or selected
  recommendation: 'BUY' | 'HOLD' | 'SELL';
  projections: ProjectionYear[];
}

export interface ProjectionYear {
  year: number;
  bookValueBeg: number;
  roe: number;
  netIncome: number;
  costOfEquity: number;
  capitalCharge: number;
  excessReturn: number;
  pvExcessReturn: number;
}

@Injectable({ providedIn: 'root' })
export class FinanceService {
  
  // Signals to hold parsed data
  peers = signal<PeerData[]>([]);
  marketData = signal<MarketData | null>(null);
  financials = signal<FinancialMetric[]>([]);
  diagnostics = signal<DiagnosticMetric[]>([]);
  valuation = signal<ValuationResult | null>(null);

  constructor() {
    this.init();
  }

  private init() {
    this.parsePeers();
    this.parseMarketData();
    this.parseFinancials();
    this.calculateDiagnostics();
    this.performValuation();
  }

  private parsePeers() {
    const lines = PEERS_CSV.trim().split('\n').slice(1); // Skip header
    const data: PeerData[] = lines.map(line => {
      const parts = line.split(';');
      return {
        ticker: parts[0],
        price: parseFloat(parts[1]),
        pbv: parseFloat(parts[2]),
        per: parseFloat(parts[3]),
        roe: parseFloat(parts[4])
      };
    });
    this.peers.set(data);
  }

  private parseMarketData() {
    const lines = MARKET_DATA_CSV.trim().split('\n').slice(1);
    const map: any = {};
    lines.forEach(line => {
      const parts = line.split(';');
      map[parts[0]] = parts[1];
    });

    this.marketData.set({
      ticker: map['ticker'],
      currentPrice: parseFloat(map['current price']),
      sharesOutstanding: parseFloat(map['shares outstanding']),
      riskFreeRate: parseFloat(map['Risk-free rate']),
      equityRiskPremium: parseFloat(map['equity risk premium']),
      beta: parseFloat(map['Beta']),
      taxRate: parseFloat(map['Corporate tax rate']),
      costOfDebt: parseFloat(map['Cost of debt'])
    });
  }

  private parseFinancials() {
    const lines = FINANCIALS_CSV.trim().split('\n');
    const years = lines[0].split(';').slice(1).filter(y => y && y.trim() !== ''); // 2020, 2021... TTM
    
    const metrics: FinancialMetric[] = [];

    lines.slice(1).forEach(line => {
      if (!line.trim() || line.startsWith(';;') || line.startsWith('PROFITABILITY') || line.startsWith('ASSETS') || line.startsWith('LIABILITIES')) return;
      
      const parts = line.split(';');
      const name = parts[0];
      const values: any = {};
      
      let hasData = false;
      years.forEach((year, index) => {
        const valStr = parts[index + 1];
        if (valStr) {
          values[year] = parseFloat(valStr);
          hasData = true;
        }
      });

      if (hasData && name) {
        metrics.push({ name: name.trim(), values });
      }
    });

    this.financials.set(metrics);
  }

  private getMetricRow(namePart: string): FinancialMetric | undefined {
    return this.financials().find(m => m.name.toLowerCase().includes(namePart.toLowerCase()));
  }

  private calculateDiagnostics() {
    const years = ['2020', '2021', '2022', '2023', '2024', 'TTM'];
    const result: DiagnosticMetric[] = [];

    const niiRow = this.getMetricRow('Net Interest Income');
    const assetsRow = this.getMetricRow('Total assets');
    const provisionRow = this.getMetricRow('Provision Expense');
    const loansRow = this.getMetricRow('Gross loans');
    const opexRow = this.getMetricRow('Operating Expenses');
    const opIncomeRow = this.getMetricRow('Total Operating Income');
    const netIncomeRow = this.getMetricRow('Net Income');
    const equityRow = this.getMetricRow('Total equity');

    years.forEach(year => {
      if (!niiRow?.values[year]) return;

      const nii = niiRow.values[year];
      const assets = assetsRow?.values[year] || 1;
      const provision = provisionRow?.values[year] || 0;
      const loans = loansRow?.values[year] || 1;
      const opex = opexRow?.values[year] || 0;
      const opIncome = opIncomeRow?.values[year] || 1;
      const netIncome = netIncomeRow?.values[year] || 0;
      const equity = equityRow?.values[year] || 1;

      // NIM Proxy: NII / Total Assets (Simplified as Avg EA not fully available)
      // To make it more realistic for a bank, usually NII / Earning Assets (~90% of assets). 
      // We will use Assets as denominator but acknowledge it's a proxy.
      const nim = nii / assets;

      // Cost of Credit = Provision / Gross Loans
      const coc = provision / loans;

      // CIR = Opex / Op Income
      const cir = opex / opIncome;

      // ROE = Net Income / Equity
      const roe = netIncome / equity;

      result.push({
        year,
        nim,
        coc,
        cir,
        roe
      });
    });

    this.diagnostics.set(result);
  }

  private performValuation() {
    const md = this.marketData();
    if (!md) return;

    // 1. Cost of Equity (CAPM)
    // Ke = Rf + Beta * ERP
    const ke = md.riskFreeRate + (md.beta * md.equityRiskPremium);

    // 2. Excess Return Model
    // Need projections. 
    // Base Year = 2024 (using 2024 full year if available, else annualized TTM). 
    // The CSV has '2024' column, let's assume it's full year or annualized estimate. 
    // TTM is also available. Let's use TTM as base for Book Value.
    
    const equityRow = this.getMetricRow('Total equity');
    const netIncomeRow = this.getMetricRow('Net Income');
    
    if (!equityRow || !netIncomeRow) return;

    const startBookValue = equityRow.values['TTM']; 
    
    // Assumptions
    const projectionYears = 5;
    const payoutRatio = 0.40; // Assumed standard for ID Banks
    const terminalGrowth = 0.02; // 2%
    
    // ROE Projection: Converge from TTM ROE to Average of last 3 years
    const ttmROE = (netIncomeRow.values['TTM'] / equityRow.values['TTM']);
    const avgROE3Y = (
      (netIncomeRow.values['2022']/equityRow.values['2022']) + 
      (netIncomeRow.values['2023']/equityRow.values['2023']) + 
      ttmROE
    ) / 3;

    const projections: ProjectionYear[] = [];
    let currentBV = startBookValue;

    for (let i = 1; i <= projectionYears; i++) {
      // Linear interpolation of ROE towards average/sustainable level
      const projectedROE = ttmROE + (avgROE3Y - ttmROE) * (i / projectionYears);
      
      const netIncome = currentBV * projectedROE;
      const capitalCharge = currentBV * ke;
      const excessReturn = netIncome - capitalCharge;
      const pvExcessReturn = excessReturn / Math.pow(1 + ke, i);
      
      projections.push({
        year: 2024 + i,
        bookValueBeg: currentBV,
        roe: projectedROE,
        netIncome,
        costOfEquity: ke,
        capitalCharge,
        excessReturn,
        pvExcessReturn
      });

      // Roll forward BV: BV_new = BV_old + NetIncome * (1 - Payout)
      currentBV = currentBV + (netIncome * (1 - payoutRatio));
    }

    // Terminal Value of Excess Returns
    // TV_ER = (ExcessReturn_n * (1+g)) / (Ke - g)
    const lastYearER = projections[projections.length - 1].excessReturn;
    const tvER = (lastYearER * (1 + terminalGrowth)) / (ke - terminalGrowth);
    const pvTVER = tvER / Math.pow(1 + ke, projectionYears);

    const sumPvER = projections.reduce((acc, p) => acc + p.pvExcessReturn, 0);
    
    const impliedEquityValue = startBookValue + sumPvER + pvTVER; // In Millions
    const impliedSharePriceER = (impliedEquityValue * 1000000) / md.sharesOutstanding; // Adjust scale if needed (CSV vals look like full numbers)
    // Wait, CSV vals: Net Income 2023 is 60,051,870. This is likely in Millions IDR (60 Trillion).
    // Shares are 93,333,333,333 (93 Billion).
    // So Implied Value = (EquityVal_Millions * 1) / (Shares_Full / 1,000,000)
    // Or just standard: (EquityVal_Millions * 1,000,000) / Shares_Full
    const finalPriceER = (impliedEquityValue * 1000000) / md.sharesOutstanding;

    // 3. Relative Valuation
    const peers = this.peers();
    const avgPeerPBV = peers.reduce((sum, p) => sum + p.pbv, 0) / peers.length;
    const bookValuePerShare = (startBookValue * 1000000) / md.sharesOutstanding;
    const impliedPriceRelative = avgPeerPBV * bookValuePerShare;

    // Upsides
    const upsideER = (finalPriceER - md.currentPrice) / md.currentPrice;
    const upsideRelative = (impliedPriceRelative - md.currentPrice) / md.currentPrice;

    // Fair Value (Weighted: 70% Fundamental, 30% Relative)
    const fairValue = (finalPriceER * 0.7) + (impliedPriceRelative * 0.3);
    
    let rec: 'BUY' | 'HOLD' | 'SELL' = 'HOLD';
    const totalUpside = (fairValue - md.currentPrice) / md.currentPrice;
    if (totalUpside > 0.15) rec = 'BUY';
    else if (totalUpside < -0.05) rec = 'SELL';

    this.valuation.set({
      ke,
      impliedSharePriceER: finalPriceER,
      impliedSharePriceRelative: impliedPriceRelative,
      upsideER,
      upsideRelative,
      fairValue,
      recommendation: rec,
      projections
    });
  }
}
