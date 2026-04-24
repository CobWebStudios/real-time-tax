import React, { useState } from 'react';
import axios from 'axios';
import { FiHash, FiMail, FiMinusCircle } from 'react-icons/fi';
import { formatCurrency, getProfitPeriodLabel } from '../../utils/formatters';

const API_URL = '/api';

const formatAsOfDate = (dateStr) => {
  if (!dateStr) return '';
  const d = new Date(dateStr + 'T00:00:00');
  return d.toLocaleDateString('en-NZ', { day: 'numeric', month: 'long', year: 'numeric' });
};

function ManualTab({ loading, setLoading, onCalculationComplete, selectedCalculation, onEmailPreview }) {
  const [clientName, setClientName] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [profit, setProfit] = useState('');
  const [provisionalTax, setProvisionalTax] = useState('');
  const [withholdingTax, setWithholdingTax] = useState('');
  const [asOfDate, setAsOfDate] = useState(() => {
    const today = new Date();
    return today.toISOString().split('T')[0];
  });
  const [gstFrequency, setGstFrequency] = useState('2-monthly');
  const handleManualCalculate = async () => {
    if (!clientName.trim() || !clientEmail.trim() || !profit.trim() || isNaN(Number(profit)) || Number(profit) <= 0) {
      alert('Please fill in client name, email, and profit');
      return;
    }

    setLoading(true);
    try {
      const response = await axios.post(`${API_URL}/bulk-calculate`, {
        clients: [{
          client_name: clientName.trim(),
          client_email: clientEmail.trim(),
          profit: Number(profit),
          provisional_tax: Number(provisionalTax) || 0,
          withholding_tax: Number(withholdingTax) || 0,
          as_of_date: asOfDate,
          gst_frequency: gstFrequency,
        }]
      });

      if (response.data.success && response.data.calculations.length > 0) {
        onCalculationComplete(response.data.calculations[0]);
        setClientName('');
        setClientEmail('');
        setProfit('');
        setProvisionalTax('');
        setWithholdingTax('');
        alert('Tax calculation completed!');
      }
    } catch (error) {
      alert('Failed to calculate tax.');
    } finally {
      setLoading(false);
    }
  };

  const totalTaxPaid = (Number(provisionalTax) || 0) + (Number(withholdingTax) || 0);
  const hasTaxPaid = selectedCalculation && (selectedCalculation.total_tax_paid > 0);

  return (
    <div className="tab-content">
      <div className="card">
        <h2>Manual Entry</h2>

        <div className="form-group">
          <label>Client Name</label>
          <input
            type="text"
            placeholder="Enter client's full name"
            value={clientName}
            onChange={(e) => setClientName(e.target.value)}
          />
        </div>

        <div className="form-group">
          <label>Client Email</label>
          <input
            type="email"
            placeholder="client@example.com"
            value={clientEmail}
            onChange={(e) => setClientEmail(e.target.value)}
          />
        </div>

        <div className="form-group">
          <label>Profit as of date</label>
          <input
            type="date"
            value={asOfDate}
            onChange={(e) => setAsOfDate(e.target.value)}
            min="2026-04-01"
            max="2027-03-31"
          />
        </div>

        <div className="form-group">
          <label>GST Filing Frequency</label>
          <select
            value={gstFrequency}
            onChange={(e) => setGstFrequency(e.target.value)}
            style={{ padding: '14px 16px', borderRadius: '10px', border: '1px solid #e0e0e0', fontSize: '16px', background: '#f8f9fa', width: '100%' }}
          >
            <option value="2-monthly">2-Monthly GST Filer (6 instalments)</option>
            <option value="6-monthly">6-Monthly GST Filer (2 instalments)</option>
          </select>
        </div>

        <div className="form-group">
          <label>Profit from 1 April 2026 to {formatAsOfDate(asOfDate)}</label>
          <div className="input-with-prefix">
            <span className="prefix">$</span>
            <input
              type="number"
              placeholder="0.00"
              value={profit}
              onChange={(e) => setProfit(e.target.value)}
            />
          </div>
        </div>

        <div className="tax-paid-section">
          <h3 className="tax-paid-title"><FiMinusCircle /> Taxes Already Paid</h3>
          <p className="tax-paid-hint">Enter any provisional or withholding taxes already paid to deduct from total tax</p>

          <div className="form-row">
            <div className="form-group half">
              <label>Provisional Tax Paid</label>
              <div className="input-with-prefix">
                <span className="prefix">$</span>
                <input
                  type="number"
                  placeholder="0.00"
                  value={provisionalTax}
                  onChange={(e) => setProvisionalTax(e.target.value)}
                />
              </div>
            </div>

            <div className="form-group half">
              <label>Withholding Tax (RWT)</label>
              <div className="input-with-prefix">
                <span className="prefix">$</span>
                <input
                  type="number"
                  placeholder="0.00"
                  value={withholdingTax}
                  onChange={(e) => setWithholdingTax(e.target.value)}
                />
              </div>
            </div>
          </div>

          {totalTaxPaid > 0 && (
            <div className="tax-paid-summary">
              Total taxes already paid: <strong>{formatCurrency(totalTaxPaid)}</strong>
            </div>
          )}
        </div>

        <button
          className="btn btn-primary"
          onClick={handleManualCalculate}
          disabled={loading}
        >
          {loading ? 'Calculating...' : <><FiHash /> Calculate Tax</>}
        </button>

        {selectedCalculation && (
          <button
            className="btn btn-outlook"
            onClick={() => onEmailPreview(selectedCalculation)}
            style={{ marginTop: '10px' }}
          >
            <FiMail /> Send Email to {selectedCalculation.client_name}
          </button>
        )}
      </div>

      {selectedCalculation && (
        <div className="card result-card">
          <h3>Tax Summary</h3>
          <p className="client-name">{selectedCalculation.client_name}</p>

          <div className="result-grid">
            <div className="result-item">
              <span className="label">
                {selectedCalculation.as_of_date 
                  ? `Your Profit from 1 April 2026 to ${formatAsOfDate(selectedCalculation.as_of_date)}`
                  : getProfitPeriodLabel()
                }
              </span>
              <span className="value">{formatCurrency(selectedCalculation.profit)}</span>
            </div>
            <div className="result-item">
              <span className="label">Income Tax</span>
              <span className="value danger">{formatCurrency(selectedCalculation.income_tax)}</span>
            </div>
            <div className="result-item">
              <span className="label">ACC Earners' Levy</span>
              <span className="value danger">{formatCurrency(selectedCalculation.acc_levy)}</span>
            </div>
            <div className="result-item highlight">
              <span className="label">Total Tax & Levies</span>
              <span className="value danger">{formatCurrency(selectedCalculation.total_deductions)}</span>
            </div>
          </div>

          {hasTaxPaid && (
            <div className="tax-paid-results">
              <div className="tax-paid-divider">
                <span>Tax Payments Made</span>
              </div>
              {selectedCalculation.provisional_tax > 0 && (
                <div className="tax-paid-line">
                  <span>Provisional Tax Paid</span>
                  <span className="credit">-{formatCurrency(selectedCalculation.provisional_tax)}</span>
                </div>
              )}
              {selectedCalculation.withholding_tax > 0 && (
                <div className="tax-paid-line">
                  <span>Withholding Tax (RWT) Paid</span>
                  <span className="credit">-{formatCurrency(selectedCalculation.withholding_tax)}</span>
                </div>
              )}
              <div className={`residual-tax-box ${selectedCalculation.residual_tax > 0 ? 'to-pay' : 'refund'}`}>
                <span className="residual-label">
                  {selectedCalculation.residual_tax > 0 ? 'Tax Still Due As Of Today' : 'Tax Refund Expected'}
                </span>
                <span className="residual-amount">
                  {formatCurrency(Math.abs(selectedCalculation.residual_tax))}
                </span>
              </div>
            </div>
          )}

          <div className="spending-money-box">
            <span className="spending-label">Your Spending Money</span>
            <span className="spending-amount">{formatCurrency(selectedCalculation.after_tax_income)}</span>
            <span className="spending-hint">This is what's yours after all taxes and levies</span>
          </div>

          <div className="weekly-spending-box">
            <span className="weekly-label">Weekly Spending Available</span>
            <span className="weekly-period">
              {(() => {
                const asOf = selectedCalculation.as_of_date;
                const fyStart = new Date(2026, 3, 1); // 1 April 2026
                let refDate;
                if (asOf) {
                  refDate = new Date(asOf + 'T00:00:00');
                } else {
                  refDate = new Date();
                }
                const periodDays = Math.max(Math.ceil((refDate - fyStart) / (1000 * 60 * 60 * 24)) + 1, 7);
                const periodWeeks = Math.max(Math.round(periodDays / 7), 1);
                const asOfDisplay = refDate.toLocaleDateString('en-NZ', { day: 'numeric', month: 'long', year: 'numeric' });
                return `1 April 2026 to ${asOfDisplay} (${periodWeeks} weeks)`;
              })()}
            </span>
            <span className="weekly-amount">
              {(() => {
                const asOf = selectedCalculation.as_of_date;
                const fyStart = new Date(2026, 3, 1); // 1 April 2026
                let refDate;
                if (asOf) {
                  refDate = new Date(asOf + 'T00:00:00');
                } else {
                  refDate = new Date();
                }
                const periodDays = Math.max(Math.ceil((refDate - fyStart) / (1000 * 60 * 60 * 24)) + 1, 7);
                const periodWeeks = Math.max(periodDays / 7, 1);
                return formatCurrency(selectedCalculation.after_tax_income / periodWeeks);
              })()} per week
            </span>
            <span className="weekly-hint">This is the most you should be spending each week to stay within your means. Anything above this and you may not have enough to cover your tax bill.</span>
          </div>
        </div>
      )}
    </div>
  );
}

export default ManualTab;
