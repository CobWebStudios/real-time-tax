import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import * as XLSX from 'xlsx';
import { saveAs } from 'file-saver';
import { 
  FiUploadCloud, FiDownload, FiMail, FiTrash2, FiCheckCircle, 
  FiClock, FiHash, FiLink, FiX, FiSend, FiFileText
} from 'react-icons/fi';
import './App.css';

const API_URL = '/api';

function App() {
  const [activeTab, setActiveTab] = useState('xero');
  const [loading, setLoading] = useState(false);
  const [calculations, setCalculations] = useState([]);
  const [taxBrackets, setTaxBrackets] = useState(null);
  const [emailStatus, setEmailStatus] = useState(null);
  const [xeroStatus, setXeroStatus] = useState(null);
  
  // Form state
  const [clientName, setClientName] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [profit, setProfit] = useState('');
  
  // Modal state
  const [showEmailModal, setShowEmailModal] = useState(false);
  const [showXeroClientsModal, setShowXeroClientsModal] = useState(false);
  const [showUploadPreview, setShowUploadPreview] = useState(false);
  const [emailPreview, setEmailPreview] = useState(null);
  const [selectedCalculation, setSelectedCalculation] = useState(null);
  
  // Xero state
  const [xeroClients, setXeroClients] = useState([]);
  const [selectedXeroClients, setSelectedXeroClients] = useState(new Set());
  
  // Upload state
  const [uploadedData, setUploadedData] = useState([]);
  
  // Bulk email selection
  const [selectedForEmail, setSelectedForEmail] = useState(new Set());

  useEffect(() => {
    fetchCalculations();
    fetchTaxBrackets();
    fetchEmailStatus();
    fetchXeroStatus();
    
    // Check for Xero callback
    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.get('xero_success')) {
      fetchXeroStatus();
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, []);

  const fetchCalculations = async () => {
    try {
      const response = await axios.get(`${API_URL}/calculations`);
      setCalculations(response.data);
    } catch (error) {
      console.error('Error fetching calculations:', error);
    }
  };

  const fetchTaxBrackets = async () => {
    try {
      const response = await axios.get(`${API_URL}/tax-brackets`);
      setTaxBrackets(response.data);
    } catch (error) {
      console.error('Error fetching tax brackets:', error);
    }
  };

  const fetchEmailStatus = async () => {
    try {
      const response = await axios.get(`${API_URL}/email-status`);
      setEmailStatus(response.data);
    } catch (error) {
      console.error('Error fetching email status:', error);
    }
  };

  const fetchXeroStatus = async () => {
    try {
      const response = await axios.get(`${API_URL}/xero/status`);
      setXeroStatus(response.data);
    } catch (error) {
      console.error('Error fetching Xero status:', error);
    }
  };

  // Xero functions
  const handleConnectXero = async (useDemo = false) => {
    setLoading(true);
    try {
      const response = await axios.post(`${API_URL}/xero/connect?use_demo=${useDemo}`);
      if (response.data.success) {
        if (response.data.auth_url && !useDemo) {
          window.location.href = response.data.auth_url;
        } else {
          alert(`Connected to ${response.data.organisation_name} (Demo Mode)`);
          fetchXeroStatus();
        }
      }
    } catch (error) {
      alert('Failed to connect to Xero');
    } finally {
      setLoading(false);
    }
  };

  const handleDisconnectXero = async () => {
    if (window.confirm('Are you sure you want to disconnect from Xero?')) {
      try {
        await axios.post(`${API_URL}/xero/disconnect`);
        setXeroStatus(null);
        setXeroClients([]);
        fetchXeroStatus();
      } catch (error) {
        alert('Failed to disconnect');
      }
    }
  };

  const handleFetchXeroClients = async () => {
    setLoading(true);
    try {
      const response = await axios.get(`${API_URL}/xero/clients`);
      console.log('Xero clients response:', response.data);
      if (response.data.success) {
        setXeroClients(response.data.clients);
        setShowXeroClientsModal(true);
        setSelectedXeroClients(new Set());
      } else {
        // Show error details if available
        const errorMsg = response.data.error || 'Failed to fetch clients';
        const detail = response.data.detail ? `\n\nDetails: ${response.data.detail}` : '';
        alert(`${errorMsg}${detail}`);
      }
    } catch (error) {
      console.error('Fetch Xero clients error:', error);
      const errorMsg = error.response?.data?.detail || error.message || 'Failed to fetch clients from Xero';
      alert(errorMsg);
    } finally {
      setLoading(false);
    }
  };

  const toggleXeroClientSelection = (id) => {
    const newSet = new Set(selectedXeroClients);
    if (newSet.has(id)) {
      newSet.delete(id);
    } else {
      newSet.add(id);
    }
    setSelectedXeroClients(newSet);
  };

  const selectAllXeroClients = () => {
    if (selectedXeroClients.size === xeroClients.length) {
      setSelectedXeroClients(new Set());
    } else {
      setSelectedXeroClients(new Set(xeroClients.map(c => c.id)));
    }
  };

  const handleImportXeroClients = async () => {
    if (selectedXeroClients.size === 0) {
      alert('Please select at least one client to import');
      return;
    }

    // Get selected clients with their profit values
    const clientsToImport = xeroClients
      .filter(c => selectedXeroClients.has(c.id))
      .map(c => ({
        client_name: c.name,
        client_email: c.email || '',
        profit: c.financials?.profit || 0
      }));

    // Check if any selected client has zero profit
    const clientsWithoutProfit = clientsToImport.filter(c => !c.profit || c.profit <= 0);
    if (clientsWithoutProfit.length > 0) {
      alert(`Please enter profit amounts for all selected clients.\n\nMissing: ${clientsWithoutProfit.map(c => c.client_name).join(', ')}`);
      return;
    }

    setLoading(true);
    try {
      const response = await axios.post(`${API_URL}/bulk-calculate`, {
        clients: clientsToImport
      });
      
      if (response.data.success) {
        alert(`Successfully imported ${response.data.processed} clients and calculated their taxes!`);
        setShowXeroClientsModal(false);
        setSelectedXeroClients(new Set());
        setXeroClients([]);
        fetchCalculations();
        setActiveTab('history');
      }
    } catch (error) {
      alert('Failed to import clients');
    } finally {
      setLoading(false);
    }
  };

  // Excel functions
  const handleDownloadTemplate = async () => {
    window.open(`${API_URL}/download-template`, '_blank');
  };

  const handleFileUpload = (event) => {
    const file = event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target.result);
        const workbook = XLSX.read(data, { type: 'array' });
        const sheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[sheetName];
        const jsonData = XLSX.utils.sheet_to_json(worksheet);

        const clients = jsonData.map((row) => ({
          client_name: row['Client Name'] || row['client_name'] || '',
          client_email: row['Client Email'] || row['client_email'] || '',
          profit: parseFloat(row['Annual Profit (NZD)'] || row['profit'] || row['Profit'] || 0),
        })).filter((c) => c.client_name && c.client_email && c.profit > 0);

        if (clients.length === 0) {
          alert('No valid client data found in the Excel file.');
          return;
        }

        setUploadedData(clients);
        setShowUploadPreview(true);
      } catch (error) {
        alert('Failed to read Excel file.');
      }
    };
    reader.readAsArrayBuffer(file);
    event.target.value = '';
  };

  const handleProcessUpload = async () => {
    if (uploadedData.length === 0) return;

    setLoading(true);
    try {
      const response = await axios.post(`${API_URL}/bulk-calculate`, {
        clients: uploadedData
      });

      if (response.data.success) {
        alert(`Processed ${response.data.processed} client calculations!`);
        setShowUploadPreview(false);
        setUploadedData([]);
        fetchCalculations();
        setActiveTab('history');
      }
    } catch (error) {
      alert('Failed to process calculations.');
    } finally {
      setLoading(false);
    }
  };

  // Manual calculation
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
        setSelectedCalculation(response.data.calculations[0]);
        fetchCalculations();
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

  // Email functions
  const handleEmailPreview = async (calculation) => {
    setLoading(true);
    try {
      const response = await axios.get(`${API_URL}/calculations/${calculation.id}/email-preview`);
      setEmailPreview(response.data);
      setSelectedCalculation(calculation);
      setShowEmailModal(true);
    } catch (error) {
      alert('Failed to load email preview');
    } finally {
      setLoading(false);
    }
  };

  const handleSendEmail = async () => {
    if (!selectedCalculation) return;

    setLoading(true);
    try {
      const response = await axios.post(`${API_URL}/calculations/${selectedCalculation.id}/send-email`);
      if (response.data.success) {
        alert(`Email sent to ${emailPreview?.to}`);
        setShowEmailModal(false);
        fetchCalculations();
      } else {
        alert(response.data.message || 'Failed to send email');
      }
    } catch (error) {
      alert('Failed to send email');
    } finally {
      setLoading(false);
    }
  };

  const handleSendBulkEmails = async () => {
    if (selectedForEmail.size === 0) {
      alert('Please select at least one calculation to email');
      return;
    }

    if (!window.confirm(`Send emails to ${selectedForEmail.size} client(s)?`)) return;

    setLoading(true);
    try {
      const response = await axios.post(`${API_URL}/send-bulk-emails`, 
        Array.from(selectedForEmail)
      );
      if (response.data.success) {
        alert(`Successfully sent ${response.data.sent_count} email(s)`);
        setSelectedForEmail(new Set());
        fetchCalculations();
      } else {
        alert(response.data.message || 'Failed to send emails');
      }
    } catch (error) {
      alert('Failed to send bulk emails');
    } finally {
      setLoading(false);
    }
  };

  const toggleEmailSelection = (id) => {
    const newSet = new Set(selectedForEmail);
    if (newSet.has(id)) {
      newSet.delete(id);
    } else {
      newSet.add(id);
    }
    setSelectedForEmail(newSet);
  };

  const selectAllForEmail = () => {
    const unsentCalcs = calculations.filter(c => !c.email_sent);
    if (selectedForEmail.size === unsentCalcs.length) {
      setSelectedForEmail(new Set());
    } else {
      setSelectedForEmail(new Set(unsentCalcs.map(c => c.id)));
    }
  };

  const handleDeleteCalculation = async (id) => {
    if (!window.confirm('Are you sure you want to delete this calculation?')) return;
    
    try {
      await axios.delete(`${API_URL}/calculations/${id}`);
      setCalculations(prev => prev.filter(c => c.id !== id));
      selectedForEmail.delete(id);
      setSelectedForEmail(new Set(selectedForEmail));
    } catch (error) {
      alert('Failed to delete calculation');
    }
  };

  const formatCurrency = (amount) => {
    return `NZ$${amount.toLocaleString('en-NZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  const formatDate = (dateString) => {
    return new Date(dateString).toLocaleDateString('en-NZ', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  return (
    <div className="app">
      {/* Header */}
      <header className="header">
        <div className="header-content">
          <h1>NZTaxation Calculator</h1>
          <p>Income Tax + ACC Levies • 2025/2026</p>
        </div>
      </header>

      {/* Navigation */}
      <nav className="nav">
        <button 
          className={`nav-tab ${activeTab === 'xero' ? 'active' : ''}`}
          onClick={() => setActiveTab('xero')}
        >
          <span className="xero-icon">X</span>
          Xero
        </button>
        <button 
          className={`nav-tab ${activeTab === 'upload' ? 'active' : ''}`}
          onClick={() => setActiveTab('upload')}
        >
          <FiUploadCloud />
          Excel
        </button>
        <button 
          className={`nav-tab ${activeTab === 'manual' ? 'active' : ''}`}
          onClick={() => setActiveTab('manual')}
        >
          <FiHash />
          Manual
        </button>
        <button 
          className={`nav-tab ${activeTab === 'history' ? 'active' : ''}`}
          onClick={() => setActiveTab('history')}
        >
          <FiClock />
          History ({calculations.length})
        </button>
      </nav>

      {/* Main Content */}
      <main className="main">
        {/* Xero Tab */}
        {activeTab === 'xero' && (
          <div className="tab-content">
            <div className="card xero-card">
              <div className="xero-header">
                <div className="xero-logo">xero</div>
                <div className="xero-info">
                  <h2>Xero Practice Manager</h2>
                  <p>{xeroStatus?.connected 
                    ? `Connected to ${xeroStatus.organisation_name}`
                    : 'Import client contacts and enter profit data'
                  }</p>
                </div>
              </div>

              {xeroStatus?.is_demo && xeroStatus?.connected && (
                <div className="demo-banner">
                  <span>ℹ️</span> Demo Mode - Using sample data
                </div>
              )}

              {xeroStatus?.connected ? (
                <div className="xero-connected">
                  <div className="status-badge success">
                    <FiCheckCircle /> Connected
                  </div>
                  <button className="btn btn-xero" onClick={handleFetchXeroClients} disabled={loading}>
                    {loading ? 'Loading...' : <><FiDownload /> Fetch Clients</>}
                  </button>
                  <button className="btn-link danger" onClick={handleDisconnectXero}>
                    Disconnect
                  </button>
                </div>
              ) : (
                <div className="xero-buttons">
                  <button className="btn btn-xero" onClick={() => handleConnectXero(false)} disabled={loading}>
                    {loading ? 'Connecting...' : <><FiLink /> Connect to Xero</>}
                  </button>
                  <button className="btn btn-outline-xero" onClick={() => handleConnectXero(true)} disabled={loading}>
                    <FiFileText /> Try Demo Mode
                  </button>
                </div>
              )}
            </div>

            <div className="card">
              <h3>How Xero Integration Works</h3>
              <div className="steps">
                <div className="step">
                  <div className="step-number">1</div>
                  <div className="step-content">
                    <strong>Connect Your Xero Account</strong>
                    <p>Securely link your Xero Practice Manager</p>
                  </div>
                </div>
                <div className="step">
                  <div className="step-number">2</div>
                  <div className="step-content">
                    <strong>Fetch Client Data</strong>
                    <p>Import client contacts and enter their profit figures</p>
                  </div>
                </div>
                <div className="step">
                  <div className="step-number">3</div>
                  <div className="step-content">
                    <strong>Calculate & Email</strong>
                    <p>Generate tax calculations and send to clients</p>
                  </div>
                </div>
              </div>
            </div>

            {taxBrackets && (
              <div className="card tax-info-card">
                <h3>Tax Year {taxBrackets.tax_year}</h3>
                <p>Income Tax + ACC Earners' Levy ({taxBrackets.acc_levy.rate})</p>
              </div>
            )}
          </div>
        )}

        {/* Upload Tab */}
        {activeTab === 'upload' && (
          <div className="tab-content">
            <div className="card">
              <h2>Upload Client Data</h2>
              <p className="text-gray">
                Download the Excel template, fill in your client data, then upload to calculate taxes.
              </p>

              <button className="btn btn-outline" onClick={handleDownloadTemplate}>
                <FiDownload /> Download Excel Template
              </button>

              <div className="divider"></div>

              <label className="btn btn-primary upload-btn">
                <FiUploadCloud /> Upload Excel File
                <input 
                  type="file" 
                  accept=".xlsx,.xls" 
                  onChange={handleFileUpload}
                  style={{ display: 'none' }}
                />
              </label>

              <p className="hint">Supported formats: .xlsx, .xls</p>
            </div>
          </div>
        )}

        {/* Manual Tab */}
        {activeTab === 'manual' && (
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

                <button className="btn btn-outlook" onClick={() => handleEmailPreview(selectedCalculation)}>
                  <FiMail /> Preview & Send Email
                </button>
              </div>
            )}
          </div>
        )}

        {/* History Tab */}
        {activeTab === 'history' && (
          <div className="tab-content">
            {calculations.length > 0 && (
              <div className="bulk-actions">
                <button className="btn-link" onClick={selectAllForEmail}>
                  <input 
                    type="checkbox" 
                    checked={selectedForEmail.size === calculations.filter(c => !c.email_sent).length && calculations.filter(c => !c.email_sent).length > 0}
                    readOnly
                  />
                  Select All Unsent
                </button>
                {selectedForEmail.size > 0 && (
                  <button className="btn btn-outlook btn-sm" onClick={handleSendBulkEmails}>
                    <FiSend /> Send ({selectedForEmail.size})
                  </button>
                )}
              </div>
            )}

            {calculations.length === 0 ? (
              <div className="empty-state">
                <FiFileText size={48} />
                <h3>No calculations yet</h3>
                <p>Import from Xero or upload Excel</p>
              </div>
            ) : (
              <div className="calculations-list">
                {calculations.map((calc) => (
                  <div key={calc.id} className="calculation-card">
                    <div className="calc-header">
                      <div className="checkbox-wrapper">
                        <input
                          type="checkbox"
                          checked={calc.email_sent || selectedForEmail.has(calc.id)}
                          disabled={calc.email_sent}
                          onChange={() => !calc.email_sent && toggleEmailSelection(calc.id)}
                        />
                      </div>
                      <div className="client-info">
                        <strong>{calc.client_name}</strong>
                        <span>{calc.client_email}</span>
                      </div>
                      {calc.email_sent && (
                        <span className="badge success">Sent</span>
                      )}
                    </div>

                    <div className="calc-details">
                      <div className="detail-row">
                        <span>Profit:</span>
                        <span>{formatCurrency(calc.profit)}</span>
                      </div>
                      <div className="detail-row">
                        <span>Total Tax:</span>
                        <span className="danger">{formatCurrency(calc.total_deductions)}</span>
                      </div>
                      <div className="detail-row">
                        <span>After Tax:</span>
                        <span className="success">{formatCurrency(calc.after_tax_income)}</span>
                      </div>
                    </div>

                    <div className="calc-footer">
                      <span className="date">{formatDate(calc.created_at)}</span>
                      <div className="actions">
                        <button className="btn-icon" onClick={() => handleEmailPreview(calc)}>
                          <FiMail />
                        </button>
                        <button className="btn-icon danger" onClick={() => handleDeleteCalculation(calc.id)}>
                          <FiTrash2 />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Xero Clients Modal */}
      {showXeroClientsModal && (
        <div className="modal-overlay" onClick={() => setShowXeroClientsModal(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Xero Clients</h2>
              <button className="btn-icon" onClick={() => setShowXeroClientsModal(false)}>
                <FiX />
              </button>
            </div>

            <div className="modal-actions">
              <button className="btn-link" onClick={selectAllXeroClients}>
                <input 
                  type="checkbox" 
                  checked={selectedXeroClients.size === xeroClients.length}
                  readOnly
                />
                Select All ({xeroClients.length})
              </button>
              {selectedXeroClients.size > 0 && (
                <button className="btn btn-primary btn-sm" onClick={handleImportXeroClients} disabled={loading}>
                  {loading ? 'Importing...' : <><FiCheckCircle /> Calculate ({selectedXeroClients.size})</>}
                </button>
              )}
            </div>

            <div className="modal-content">
              {xeroClients.map((client) => (
                <div 
                  key={client.id} 
                  className={`xero-client-card ${selectedXeroClients.has(client.id) ? 'selected' : ''}`}
                  onClick={() => toggleXeroClientSelection(client.id)}
                >
                  <div className="xero-client-header">
                    <input 
                      type="checkbox" 
                      checked={selectedXeroClients.has(client.id)}
                      readOnly
                    />
                    <div className="xero-client-info">
                      <strong>{client.name}</strong>
                      <span>{client.email || 'No email'}</span>
                    </div>
                    <span className="industry-badge">{client.industry}</span>
                  </div>
                  <div className="xero-client-profit-input" onClick={(e) => e.stopPropagation()}>
                    <label>Annual Profit (NZD):</label>
                    <div className="input-with-prefix small">
                      <span className="prefix">$</span>
                      <input
                        type="number"
                        placeholder="Enter profit"
                        value={client.financials?.profit || ''}
                        onChange={(e) => {
                          const newClients = xeroClients.map(c => 
                            c.id === client.id 
                              ? {...c, financials: {...c.financials, profit: parseFloat(e.target.value) || 0}}
                              : c
                          );
                          setXeroClients(newClients);
                        }}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Upload Preview Modal */}
      {showUploadPreview && (
        <div className="modal-overlay" onClick={() => setShowUploadPreview(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Upload Preview</h2>
              <button className="btn-icon" onClick={() => setShowUploadPreview(false)}>
                <FiX />
              </button>
            </div>

            <div className="modal-content">
              <p className="preview-count">{uploadedData.length} client(s) found</p>
              
              {uploadedData.map((client, index) => (
                <div key={index} className="preview-item">
                  <strong>{client.client_name}</strong>
                  <span>{client.client_email}</span>
                  <span className="profit">{formatCurrency(client.profit)}</span>
                </div>
              ))}

              <button 
                className="btn btn-primary" 
                onClick={handleProcessUpload}
                disabled={loading}
              >
                {loading ? 'Processing...' : <><FiCheckCircle /> Calculate All Taxes</>}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Email Preview Modal */}
      {showEmailModal && emailPreview && (
        <div className="modal-overlay" onClick={() => setShowEmailModal(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Email Preview</h2>
              <button className="btn-icon" onClick={() => setShowEmailModal(false)}>
                <FiX />
              </button>
            </div>

            <div className="modal-content">
              <div className="email-header-row">
                <span className="label">To:</span>
                <span>{emailPreview.to_name} ({emailPreview.to})</span>
              </div>
              <div className="email-header-row">
                <span className="label">Subject:</span>
                <span>{emailPreview.subject}</span>
              </div>

              <div className="email-body">
                <h4>Email Content:</h4>
                <div className="email-preview-box">
                  <pre>{emailPreview.body_text}</pre>
                </div>
              </div>

              <div className={`email-status-notice ${emailStatus?.configured ? 'success' : 'warning'}`}>
                {emailStatus?.configured 
                  ? `✓ Email will be sent from: ${emailStatus.from_address}`
                  : '⚠ Email sending is not configured'
                }
              </div>

              <button 
                className="btn btn-outlook" 
                onClick={handleSendEmail}
                disabled={loading}
              >
                {loading ? 'Sending...' : <><FiSend /> Send Email</>}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
