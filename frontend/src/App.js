import React, { useState, useEffect } from 'react';
import axios from 'axios';
import * as XLSX from 'xlsx';
import './App.css';

// Components
import Header from './components/Header';
import Navigation from './components/Navigation';
import XeroTab from './components/tabs/XeroTab';
import ExcelTab from './components/tabs/ExcelTab';
import ManualTab from './components/tabs/ManualTab';
import HistoryTab from './components/tabs/HistoryTab';
import ProsaicTab from './components/tabs/ProsaicTab';
import JobsTab from './components/tabs/JobsTab';
import XeroClientsModal from './components/modals/XeroClientsModal';
import UploadPreviewModal from './components/modals/UploadPreviewModal';
import EmailPreviewModal from './components/modals/EmailPreviewModal';

const API_URL = '/api';

function App() {
  const [activeTab, setActiveTab] = useState('prosaic');
  const [loading, setLoading] = useState(false);
  const [calculations, setCalculations] = useState([]);
  const [taxBrackets, setTaxBrackets] = useState(null);
  const [emailStatus, setEmailStatus] = useState(null);
  const [xeroStatus, setXeroStatus] = useState(null);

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

    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.get('xero_success')) {
      fetchXeroStatus();
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, []);

  // ==================== DATA FETCHING ====================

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

  // ==================== XERO HANDLERS ====================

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
      if (response.data.success) {
        setXeroClients(response.data.clients);
        setShowXeroClientsModal(true);
        setSelectedXeroClients(new Set());
      } else {
        const errorMsg = response.data.error || 'Failed to fetch clients';
        const detail = response.data.detail ? `\n\nDetails: ${response.data.detail}` : '';
        alert(`${errorMsg}${detail}`);
      }
    } catch (error) {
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

    const clientsToImport = xeroClients
      .filter(c => selectedXeroClients.has(c.id))
      .map(c => ({
        client_name: c.name,
        client_email: c.email || '',
        profit: c.financials?.profit || 0
      }));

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

  // ==================== EXCEL HANDLERS ====================

  const handleDownloadTemplate = () => {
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
          provisional_tax: parseFloat(row['Provisional Tax Paid'] || row['provisional_tax'] || 0),
          withholding_tax: parseFloat(row['Withholding Tax (RWT)'] || row['withholding_tax'] || 0),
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

  // ==================== EMAIL HANDLERS ====================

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

  // ==================== HISTORY HANDLERS ====================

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

  const handleDeleteAllCalculations = async () => {
    if (!window.confirm(`Are you sure you want to delete all ${calculations.length} calculations? This cannot be undone.`)) return;

    try {
      await axios.delete(`${API_URL}/calculations`);
      setCalculations([]);
      setSelectedForEmail(new Set());
      alert('All calculations deleted');
    } catch (error) {
      alert('Failed to delete calculations');
    }
  };

  // ==================== MANUAL CALCULATION CALLBACK ====================

  const handleCalculationComplete = (calculation) => {
    setSelectedCalculation(calculation);
    fetchCalculations();
  };

  // ==================== RENDER ====================

  return (
    <div className="app">
      <Header />
      <Navigation
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        calculationsCount={calculations.length}
      />

      <main className="main">
        {activeTab === 'xero' && (
          <XeroTab
            xeroStatus={xeroStatus}
            loading={loading}
            taxBrackets={taxBrackets}
            onConnectXero={handleConnectXero}
            onDisconnectXero={handleDisconnectXero}
            onFetchClients={handleFetchXeroClients}
          />
        )}

        {activeTab === 'upload' && (
          <ExcelTab
            onDownloadTemplate={handleDownloadTemplate}
            onFileUpload={handleFileUpload}
          />
        )}

        {activeTab === 'manual' && (
          <ManualTab
            loading={loading}
            setLoading={setLoading}
            onCalculationComplete={handleCalculationComplete}
            selectedCalculation={selectedCalculation}
            onEmailPreview={handleEmailPreview}
          />
        )}

        {activeTab === 'history' && (
          <HistoryTab
            calculations={calculations}
            selectedForEmail={selectedForEmail}
            onToggleEmailSelection={toggleEmailSelection}
            onSelectAllForEmail={selectAllForEmail}
            onSendBulkEmails={handleSendBulkEmails}
            onEmailPreview={handleEmailPreview}
            onDeleteCalculation={handleDeleteCalculation}
            onDeleteAllCalculations={handleDeleteAllCalculations}
          />
        )}

        {activeTab === 'prosaic' && (
          <ProsaicTab
            loading={loading}
            setLoading={setLoading}
            onImportComplete={() => { fetchCalculations(); setActiveTab('history'); }}
          />
        )}

        {activeTab === 'jobs' && (
          <JobsTab />
        )}
      </main>

      <XeroClientsModal
        show={showXeroClientsModal}
        onClose={() => setShowXeroClientsModal(false)}
        clients={xeroClients}
        setClients={setXeroClients}
        selectedClients={selectedXeroClients}
        onToggleSelection={toggleXeroClientSelection}
        onSelectAll={selectAllXeroClients}
        onImport={handleImportXeroClients}
        loading={loading}
      />

      <UploadPreviewModal
        show={showUploadPreview}
        onClose={() => setShowUploadPreview(false)}
        data={uploadedData}
        onProcess={handleProcessUpload}
        loading={loading}
      />

      <EmailPreviewModal
        show={showEmailModal}
        onClose={() => setShowEmailModal(false)}
        preview={emailPreview}
        emailStatus={emailStatus}
        onSend={handleSendEmail}
        loading={loading}
      />
    </div>
  );
}

export default App;
