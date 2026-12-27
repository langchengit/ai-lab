import { useState } from 'react'
import s from './pay-stub-2027.module.css'

// All figures from Canada.ca pages (Canada Revenue Agency and Employment and Social Development Canada),
// checked 27 December 2026. Links are on the page.
const CPP = { ympe: 76700, exempt: 3500, rate: 0.0575, max: 4209 }
const CPP2 = { yampe: 87400, rate: 0.04, max: 428 }
const EI = { insurable: 70800, rate: 0.0164, max: 1161.12, qcRate: 0.0129, qcMax: 913.32 }
const BRACKETS: [number, number | null, string][] = [[0, 60044, '14%'], [60044, 120088, '20.5%'], [120088, 186157, '26%'], [186157, 265203, '29%'], [265203, null, '33%']]
const SRC = {
  cpp: 'https://www.canada.ca/en/revenue-agency/services/tax/businesses/topics/payroll/payroll-deductions-contributions/canada-pension-plan-cpp/cpp-contribution-rates-maximums-exemptions.html',
  cpp2: 'https://www.canada.ca/en/revenue-agency/services/tax/businesses/topics/payroll/calculating-deductions/making-deductions/second-additional-cpp-contribution-rates-maximums.html',
  ei: 'https://www.canada.ca/en/employment-social-development/news/2026/09/canada-employment-insurance-commission-confirms-2027-employment-insurance-premium-rate.html',
  eiMax: 'https://www.canada.ca/en/revenue-agency/services/tax/businesses/topics/payroll/payroll-deductions-contributions/employment-insurance-ei/ei-premium-rates-maximums.html',
  limits: 'https://www.canada.ca/en/revenue-agency/services/tax/registered-plans-administrators/pspa/mp-rrsp-dpsp-tfsa-limits-ympe.html',
  tables: 'https://www.canada.ca/en/revenue-agency/services/forms-publications/payroll/t4032-payroll-deductions-tables/t4032on-jan/t4032on-january-general-information.html',
}
const $ = (n: number, d = 2) => n.toLocaleString('en-CA', { style: 'currency', currency: 'CAD', minimumFractionDigits: d, maximumFractionDigits: d })

export default function PayStub2027() {
  const [pay, setPay] = useState('65000')
  const [qc, setQc] = useState(false)
  const n = Math.max(0, Number(pay.replace(/[^\d.]/g, '')) || 0)
  const cpp = Math.min(CPP.max, Math.max(0, Math.min(n, CPP.ympe) - CPP.exempt) * CPP.rate)
  const cpp2 = Math.min(CPP2.max, Math.max(0, Math.min(n, CPP2.yampe) - CPP.ympe) * CPP2.rate)
  const ei = qc ? Math.min(EI.qcMax, Math.min(n, EI.insurable) * EI.qcRate) : Math.min(EI.max, Math.min(n, EI.insurable) * EI.rate)
  const capDate = (max: number, per: number) => (per <= 0 || n <= 0 ? null : max / (per / 26))

  const eiRate = qc ? EI.qcRate : EI.rate
  const cppStops = n > CPP.ympe ? capDate(CPP.max, (n - CPP.exempt) * CPP.rate) : null
  const eiStops = n > EI.insurable ? capDate(qc ? EI.qcMax : EI.max, n * eiRate) : null

  return (
    <main className={s.page}>
      <header className={s.mast}>
        <p className={s.date}>Sunday 27 December 2026 · Canada</p>
        <h1 className={s.title}>The 2027 numbers</h1>
        <p className={s.dek}>On 1 January the CPP rate falls, the TFSA limit goes up to $7,500, and the federal brackets move up 2.6%. Here is what changes, from the government's own tables, and what it does to one paycheque.</p>
      </header>

      <div className={s.grid}>
        <article className={s.story}>
          <h2 className={s.h2}>Canada Pension Plan</h2>
          <p>The combined CPP rate for employees drops from 5.95% to 5.75%, because the base rate falls from 4.95% to 4.75%. The first additional rate is unchanged. Maximum pensionable earnings rise to {$(CPP.ympe, 0)} with the {$(CPP.exempt, 0)} basic exemption, so the most an employee pays is {$(CPP.max)}, against $4,230.45 in 2026. Employers match it. <a href={SRC.cpp}>CRA</a></p>
          <p>The second tier, CPP2, is 4% on earnings between {$(CPP.ympe, 0)} and {$(CPP2.yampe, 0)}, up to {$(CPP2.max, 0)}. <a href={SRC.cpp2}>CRA</a></p>

          <h2 className={s.h2}>Employment Insurance</h2>
          <p>The 2027 premium is $1.64 per $100 of insurable earnings ($2.30 for employers), on earnings up to {$(EI.insurable, 0)}, for a maximum of {$(EI.max)}. In Quebec, which runs its own parental insurance plan, workers pay $1.29 per $100, up to {$(EI.qcMax)}. The Commission forecasts a cumulative deficit of $15.6 billion in the EI Operating Account at the end of 2026. <a href={SRC.ei}>ESDC</a>, <a href={SRC.eiMax}>CRA</a></p>

          <h2 className={s.h2}>Savings limits</h2>
          <table className={s.tbl}>
            <tbody>
              <tr><th>TFSA dollar limit</th><td>$7,500</td><td className={s.was}>was $7,000</td></tr>
              <tr><th>RRSP dollar limit</th><td>$35,390</td><td className={s.was}>applies to 2027 contributions</td></tr>
              <tr><th>Money purchase limit</th><td>$36,390</td><td className={s.was}>registered pension plans</td></tr>
            </tbody>
          </table>
          <p className={s.small}>The TFSA limit is indexed to inflation and rounded to the nearest $500, which is why it moves in steps. <a href={SRC.limits}>CRA</a></p>

          <h2 className={s.h2}>Federal tax brackets</h2>
          <table className={s.tbl}>
            <thead><tr><th>Taxable income</th><th>Rate</th></tr></thead>
            <tbody>{BRACKETS.map(([a, b, r]) => <tr key={a}><td>{b === null ? `over ${$(a, 0)}` : a === 0 ? `up to ${$(b, 0)}` : `${$(a, 0)} to ${$(b, 0)}`}</td><td>{r}</td></tr>)}</tbody>
          </table>
          <p className={s.small}>Thresholds are indexed by 2.6% for 2027, as are the tax credit amounts. Provinces set their own brackets. <a href={SRC.tables}>CRA payroll tables, January 2027</a></p>
        </article>

        <aside className={s.stub} aria-labelledby="stub-h">
          <h2 id="stub-h" className={s.stubHead}>Your 2027 deductions</h2>
          <label className={s.field}>Annual employment income
            <input inputMode="decimal" value={pay} onChange={(e) => setPay(e.target.value)} />
          </label>
          <label className={s.check}><input type="checkbox" checked={qc} onChange={(e) => setQc(e.target.checked)} /> I work in Quebec (EI only; Quebec pays QPP instead of CPP)</label>
          <table className={s.lines}>
            <thead><tr><th /><th>Year</th><th>Per pay</th></tr></thead>
            <tbody>
              {!qc && <tr><th>CPP</th><td>{$(cpp)}</td><td>{$(cpp / 26)}</td></tr>}
              {!qc && <tr><th>CPP2</th><td>{$(cpp2)}</td><td>{$(cpp2 / 26)}</td></tr>}
              <tr><th>EI</th><td>{$(ei)}</td><td>{$(ei / 26)}</td></tr>
              <tr className={s.tot}><th>Total</th><td>{$((qc ? 0 : cpp + cpp2) + ei)}</td><td>{$(((qc ? 0 : cpp + cpp2) + ei) / 26)}</td></tr>
            </tbody>
          </table>
          <p className={s.small}>Per pay assumes 26 pays a year, spread evenly. {!qc && cppStops ? `At this income your CPP maximum is reached around pay ${Math.ceil(cppStops)}, after which base CPP stops coming off. ` : ''}{eiStops ? `EI stops around pay ${Math.ceil(eiStops)}.` : ''} Income tax is not included. Quebec workers' QPP is set by Retraite Québec and is not shown.</p>
        </aside>
      </div>

      <footer className={s.foot}>
        Every figure here is from Canada.ca, checked on 27 December 2026: <a href={SRC.cpp}>CPP rates and maximums</a>, <a href={SRC.cpp2}>CPP2</a>, <a href={SRC.ei}>2027 EI premium rate</a>, <a href={SRC.eiMax}>EI maximums</a>, <a href={SRC.limits}>TFSA, RRSP and pension limits</a>, <a href={SRC.tables}>January 2027 payroll tables</a>. This is a summary, not tax advice.
      </footer>
    </main>
  )
}
