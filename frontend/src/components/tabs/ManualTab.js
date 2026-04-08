import React, { useState } from 'react';
import axios from 'axios';
import { FiHash, FiMail } from 'react-icons/fi';
import { formatCurrency } from '../../utils/formatters';

const API_URL = '/api';

function ManualTab({ loading, setLoading, onCalculationComplete, selectedCalculation, onEmailPreview }) {
  const [clientName, setClientName] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [profit, setProfit] = useState('');

  const handleManualCalculate = async () => {
    if (!clientName.trim() || !clientEmail.trim() || !profit.trim() || isNaN(Number(profit)) || Number(profit) <= 0) {
      alert('Please fill in all fields with valid data');
      return;
    }

    setLoading(true);
    try {
      const response = await axios.post(`${API_URL}/bulk-calculate`, {
        clients: [{
          client_name: clientName.trim(),
          client_email: clientEmail.trim(),
          profit: Number(profit),
        }]
      });

      if (response.data.success && response.data.calculations.length > 0) {
        onCalculationComplete(response.data.calculations[0]);
        setClientName('');
        setClientEmail('');
        setProfit('');
        alert('Tax calculation completed!');
      }
    } catch (error) {
      alert('Failed to calculate tax.');
    } finally {
      setLoading(false);
    }
  };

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
          <label>Annual Profit (NZD)</label>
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

        <button
          className="btn btn-primary"
          onClick={handleManualCalculate}
          disabled={loading}
        >
          {loading ? 'Calculating...' : <><FiHash /> Calculate Tax</>}
        </button>
      </div>

      {selectedCalculation && (
        <div className="card result-card">
          <h3>Latest Calculation</h3>
          <p className="client-name">{selectedCalculation.client_name}</p>

          <div className="result-grid">
            <div className="result-item">
              <span className="label">Profit</span>
              <span className="value">{formatCurrency(selectedCalculation.profit)}</span>
            </div>
            <div className="result-item">
              <span className="label">Income Tax</span>
              <span className="value danger">{formatCurrency(selectedCalculation.income_tax)}</span>
            </div>
            <div className="result-item">
              <span className="label">ACC Levy</span>
              <span className="value danger">{formatCurrency(selectedCalculation.acc_levy)}</span>
            </div>
            <div className="result-item">
              <span className="label">After Tax</span>
              <span className="value success">{formatCurrency(selectedCalculation.after_tax_income)}</span>
            </div>
          </div>

          <button className="btn btn-outlook" onClick={() => onEmailPreview(selectedCalculation)}>
            <FiMail /> Preview & Send Email
          </button>
        </div>
      )}
    </div>
  );
}

export default ManualTab;
