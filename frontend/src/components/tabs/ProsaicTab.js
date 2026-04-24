import React, { useState } from 'react';
import axios from 'axios';
import { FiDownload, FiCheckCircle, FiDollarSign } from 'react-icons/fi';
import { formatCurrency } from '../../utils/formatters';

const API_URL = '/api';

function ProsaicTab({ loading, setLoading, onImportComplete }) {
  const [entities, setEntities] = useState([]);
  const [selectedEntities, setSelectedEntities] = useState(new Set());
  const [fetched, setFetched] = useState(false);
  const [fetchProgress, setFetchProgress] = useState('');

  // YTD Period (for tax calculation) - always custom dates
  const [ytdStartDate, setYtdStartDate] = useState('2026-04-01');
  const [ytdEndDate, setYtdEndDate] = useState(() => {
    const today = new Date();
    return today.toISOString().split('T')[0];
  });

  // Report Period (for reference in email)
  const [reportPeriodType, setReportPeriodType] = useState('custom');
  const [reportStartDate, setReportStartDate] = useState(() => {
    const now = new Date();
    const first = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    return first.toISOString().split('T')[0];
  });
  const [reportEndDate, setReportEndDate] = useState(() => {
    const now = new Date();
    const last = new Date(now.getFullYear(), now.getMonth(), 0);
    return last.toISOString().split('T')[0];
  });

  // When report period type changes, auto-compute report dates
  const handleReportPeriodChange = (type) => {
    setReportPeriodType(type);
    const now = new Date();
    let start, end;
    if (type === 'last-month') {
      start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      end = new Date(now.getFullYear(), now.getMonth(), 0);
    } else if (type === 'this-month') {
      start = new Date(now.getFullYear(), now.getMonth(), 1);
      end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    } else if (type === 'last-quarter') {
      const qm = Math.floor(now.getMonth() / 3) * 3;
      start = new Date(now.getFullYear(), qm - 3, 1);
      end = new Date(now.getFullYear(), qm, 0);
    } else if (type === 'this-quarter') {
      const qm = Math.floor(now.getMonth() / 3) * 3;
      start = new Date(now.getFullYear(), qm, 1);
      end = new Date(now.getFullYear(), qm + 3, 0);
    } else {
      return; // custom - user enters manually
    }
    setReportStartDate(start.toISOString().split('T')[0]);
    setReportEndDate(end.toISOString().split('T')[0]);
  };

  const handleFetchEntities = async () => {
    if (!ytdStartDate || !ytdEndDate) {
      alert('Please set the YTD period start and end dates.');
      return;
    }

    setLoading(true);
    setFetchProgress('Connecting to Prosaic...');
    try {
      let step = 0;
      const steps = [
        'Connecting to Prosaic...',
        'Loading entities...',
        'Fetching YTD profit & loss...',
        'Crunching the numbers...',
        'Almost there...',
      ];
      const timer = setInterval(() => {
        step = Math.min(step + 1, steps.length - 1);
        setFetchProgress(steps[step]);
      }, 3000);

      // Always fetch using the YTD period (custom dates)
      const params = {
        period_type: 'custom',
        start_date: ytdStartDate,
        end_date: ytdEndDate,
      };

      const response = await axios.get(`${API_URL}/prosaic/entities-with-profit`, { params });

      clearInterval(timer);

      if (response.data.success) {
        setEntities(response.data.entities);
        setFetched(true);
        setSelectedEntities(new Set());
        setFetchProgress('');
      }
    } catch (error) {
      setFetchProgress('');
      alert('Failed to fetch entities from Prosaic: ' + (error.response?.data?.detail || error.message));
    } finally {
      setLoading(false);
    }
  };

  const toggleSelection = (id) => {
    const newSet = new Set(selectedEntities);
    if (newSet.has(id)) {
      newSet.delete(id);
    } else {
      newSet.add(id);
    }
    setSelectedEntities(newSet);
  };

  const selectAll = () => {
    if (selectedEntities.size === entities.length) {
      setSelectedEntities(new Set());
    } else {
      setSelectedEntities(new Set(entities.map(e => e.id)));
    }
  };

  const handleImport = async () => {
    const selected = entities.filter(e => selectedEntities.has(e.id));
    const withProfit = selected.filter(e => e.net_profit > 0);

    if (withProfit.length === 0) {
      alert('No selected entities have positive profit. Please select entities with profit > $0.');
      return;
    }

    // YTD dates are used for the email report period and tax calculation
    // Report dates are stored for reference
    const clients = withProfit.map(e => ({
      client_name: e.client_name || e.name,
      client_email: e.client_email || '',
      profit: e.net_profit,
      provisional_tax: e.provisional_tax || 0,
      withholding_tax: e.withholding_tax || 0,
      period_start_date: ytdStartDate,
      as_of_date: ytdEndDate,
    }));

    const missingEmail = clients.filter(c => !c.client_email);
    if (missingEmail.length > 0) {
      alert(`Missing email for: ${missingEmail.map(c => c.client_name).join(', ')}\n\nPlease add emails before importing.`);
      return;
    }

    setLoading(true);
    try {
      const response = await axios.post(`${API_URL}/bulk-calculate`, { clients });
      if (response.data.success) {
        alert(`Successfully imported ${response.data.processed} entities and calculated their taxes!`);
        onImportComplete();
        setSelectedEntities(new Set());
      }
    } catch (error) {
      alert('Failed to import: ' + (error.response?.data?.detail || error.message));
    } finally {
      setLoading(false);
    }
  };

  const updateEntityField = (id, field, value) => {
    setEntities(prev => prev.map(e =>
      e.id === id ? { ...e, [field]: value } : e
    ));
  };

  return (
    <div className="tab-content">
      <div className="card prosaic-card">
        <div className="prosaic-header">
          <div className="prosaic-logo">prosaic</div>
          <div className="prosaic-info">
            <h2>Prosaic Accounting</h2>
            <p>Import client profit data directly from Prosaic</p>
          </div>
        </div>

        <div className="prosaic-controls">
          {/* YTD Period - for tax calculation */}
          <div style={{ background: '#fdf8e8', border: '1px solid #f0d77b', borderRadius: '10px', padding: '14px', marginBottom: '14px' }}>
            <label style={{ fontSize: '13px', fontWeight: '700', color: '#b8860b', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '8px', display: 'block' }}>YTD Period (for tax calculation)</label>
            <p style={{ fontSize: '12px', color: '#8b6914', margin: '0 0 10px 0' }}>This is the cumulative profit period used for accurate tax bracket calculations and shown in the email report.</p>
            <div style={{ display: 'flex', gap: '10px' }}>
              <div className="form-group" style={{ flex: 1, marginBottom: 0 }}>
                <label style={{ fontSize: '12px' }}>Start Date</label>
                <input
                  type="date"
                  value={ytdStartDate}
                  onChange={(e) => setYtdStartDate(e.target.value)}
                  style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid #ddd', fontSize: '14px', width: '100%', boxSizing: 'border-box' }}
                />
              </div>
              <div className="form-group" style={{ flex: 1, marginBottom: 0 }}>
                <label style={{ fontSize: '12px' }}>End Date</label>
                <input
                  type="date"
                  value={ytdEndDate}
                  onChange={(e) => setYtdEndDate(e.target.value)}
                  style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid #ddd', fontSize: '14px', width: '100%', boxSizing: 'border-box' }}
                />
              </div>
            </div>
          </div>

          {/* Report Period - for reference */}
          <div style={{ background: '#f0f4f8', border: '1px solid #c8d6e5', borderRadius: '10px', padding: '14px', marginBottom: '14px' }}>
            <label style={{ fontSize: '13px', fontWeight: '700', color: '#555', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '8px', display: 'block' }}>Report Period (optional reference)</label>
            <p style={{ fontSize: '12px', color: '#777', margin: '0 0 10px 0' }}>Specific month or quarter being reported — for your internal reference only.</p>
            <div className="form-group" style={{ marginBottom: '10px' }}>
              <select
                value={reportPeriodType}
                onChange={(e) => handleReportPeriodChange(e.target.value)}
                style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid #ddd', fontSize: '14px', width: '100%' }}
              >
                <option value="last-month">Last Month</option>
                <option value="this-month">This Month</option>
                <option value="last-quarter">Last Quarter</option>
                <option value="this-quarter">This Quarter</option>
                <option value="custom">Custom...</option>
              </select>
            </div>
            <div style={{ display: 'flex', gap: '10px' }}>
              <div className="form-group" style={{ flex: 1, marginBottom: 0 }}>
                <label style={{ fontSize: '12px' }}>From</label>
                <input
                  type="date"
                  value={reportStartDate}
                  onChange={(e) => setReportStartDate(e.target.value)}
                  style={{ padding: '8px 10px', borderRadius: '8px', border: '1px solid #ddd', fontSize: '13px', width: '100%', boxSizing: 'border-box', background: '#fff' }}
                />
              </div>
              <div className="form-group" style={{ flex: 1, marginBottom: 0 }}>
                <label style={{ fontSize: '12px' }}>To</label>
                <input
                  type="date"
                  value={reportEndDate}
                  onChange={(e) => setReportEndDate(e.target.value)}
                  style={{ padding: '8px 10px', borderRadius: '8px', border: '1px solid #ddd', fontSize: '13px', width: '100%', boxSizing: 'border-box', background: '#fff' }}
                />
              </div>
            </div>
          </div>

          <button className="btn btn-prosaic" onClick={handleFetchEntities} disabled={loading}>
            {loading ? 'Fetching...' : <><FiDownload /> Fetch Entities &amp; YTD Profit</>}
          </button>

          {loading && fetchProgress && (
            <div className="prosaic-progress">
              <div className="prosaic-progress-bar">
                <div className="prosaic-progress-fill"></div>
              </div>
              <span className="prosaic-progress-text">{fetchProgress}</span>
            </div>
          )}
        </div>
      </div>

      {fetched && entities.length > 0 && (
        <div className="card">
          <div className="modal-actions" style={{ marginBottom: '12px' }}>
            <button className="btn-link" onClick={selectAll}>
              <input
                type="checkbox"
                checked={selectedEntities.size === entities.length && entities.length > 0}
                readOnly
              />
              Select All ({entities.length})
            </button>
            {selectedEntities.size > 0 && (
              <button className="btn btn-primary btn-sm" onClick={handleImport} disabled={loading}>
                {loading ? 'Importing...' : <><FiCheckCircle /> Calculate Tax ({selectedEntities.size})</>}
              </button>
            )}
          </div>

          <div className="prosaic-entity-list">
            {entities.map((entity) => (
              <div
                key={entity.id}
                className={`prosaic-entity-card ${selectedEntities.has(entity.id) ? 'selected' : ''}`}
                onClick={() => toggleSelection(entity.id)}
              >
                <div className="prosaic-entity-header">
                  <input
                    type="checkbox"
                    checked={selectedEntities.has(entity.id)}
                    readOnly
                  />
                  <div className="prosaic-entity-info">
                    <strong>{entity.name}</strong>
                    <span className="entity-type-badge">{entity.type}</span>
                  </div>
                  <div className="prosaic-entity-profit">
                    {entity.net_profit > 0 ? (
                      <span className="profit-positive">{formatCurrency(entity.net_profit)}</span>
                    ) : entity.net_profit < 0 ? (
                      <span className="profit-negative">-{formatCurrency(Math.abs(entity.net_profit))}</span>
                    ) : (
                      <span className="profit-zero">No data</span>
                    )}
                  </div>
                </div>

                <div className="prosaic-entity-details" onClick={(e) => e.stopPropagation()}>
                  <div className="prosaic-detail-row">
                    <label>Email:</label>
                    <input
                      type="email"
                      placeholder="client@example.com"
                      value={entity.client_email || ''}
                      onChange={(e) => updateEntityField(entity.id, 'client_email', e.target.value)}
                      style={{
                        flex: 1,
                        padding: '5px 8px',
                        border: '1px solid #ddd',
                        borderRadius: '6px',
                        fontSize: '13px',
                        backgroundColor: entity.client_email ? '#fff' : '#fff8e1'
                      }}
                    />
                  </div>
                  {entity.trading_income > 0 && (
                    <div className="prosaic-financials">
                      <span>Income: {formatCurrency(entity.trading_income)}</span>
                      <span>Expenses: {formatCurrency(entity.operating_expenses)}</span>
                    </div>
                  )}
                  <div className="prosaic-detail-row">
                    <label>Profit:</label>
                    <div className="input-with-prefix small">
                      <span className="prefix">$</span>
                      <input
                        type="number"
                        placeholder="0.00"
                        value={entity.net_profit || ''}
                        onChange={(e) => updateEntityField(entity.id, 'net_profit', parseFloat(e.target.value) || 0)}
                      />
                    </div>
                  </div>
                  <div style={{ background: '#e3f2fd', borderRadius: '6px', padding: '8px 10px', marginTop: '6px' }}>
                    <p style={{ fontSize: '11px', fontWeight: '600', color: '#1565c0', margin: '0 0 6px 0', textTransform: 'uppercase', letterSpacing: '0.3px' }}>Taxes Already Paid</p>
                    <div className="prosaic-detail-row" style={{ marginBottom: '4px' }}>
                      <label style={{ fontSize: '12px', minWidth: '110px' }}>Provisional Tax:</label>
                      <div className="input-with-prefix small">
                        <span className="prefix">$</span>
                        <input
                          type="number"
                          placeholder="0.00"
                          value={entity.provisional_tax || ''}
                          onChange={(e) => updateEntityField(entity.id, 'provisional_tax', parseFloat(e.target.value) || 0)}
                          style={{ fontSize: '12px' }}
                        />
                      </div>
                    </div>
                    <div className="prosaic-detail-row">
                      <label style={{ fontSize: '12px', minWidth: '110px' }}>Withholding Tax:</label>
                      <div className="input-with-prefix small">
                        <span className="prefix">$</span>
                        <input
                          type="number"
                          placeholder="0.00"
                          value={entity.withholding_tax || ''}
                          onChange={(e) => updateEntityField(entity.id, 'withholding_tax', parseFloat(e.target.value) || 0)}
                          style={{ fontSize: '12px' }}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {fetched && entities.length === 0 && (
        <div className="card">
          <div className="empty-state">
            <FiDollarSign size={48} />
            <h3>No entities found</h3>
            <p>No entities were returned from Prosaic</p>
          </div>
        </div>
      )}
    </div>
  );
}

export default ProsaicTab;
