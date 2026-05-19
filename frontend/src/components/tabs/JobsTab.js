import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import { FiUpload, FiPlus, FiSearch, FiUser, FiCalendar, FiAlertTriangle, FiCheckCircle, FiClock, FiRefreshCw, FiArchive, FiUserPlus, FiX, FiFilter, FiMail } from 'react-icons/fi';

const API_URL = '/api';

const STATUS_COLORS = {
  'New': '#13B5EA',
  'WIP-High Priority': '#dc3545',
  'WIP-Low Priority': '#c9a84c',
  'In Review': '#6366f1',
  'Awaiting Client Documents': '#ff9800',
  'Revision Needed': '#dc3545',
  'Complete': '#28a745',
};

const STATUS_ICONS = {
  'New': <FiPlus />,
  'In Progress': <FiClock />,
  'In Review': <FiSearch />,
  'Revision Needed': <FiRefreshCw />,
  'Complete': <FiCheckCircle />,
};

function JobsTab() {
  const [jobs, setJobs] = useState([]);
  const [counts, setCounts] = useState({});
  const [staff, setStaff] = useState([]);
  const [loading, setLoading] = useState(false);
  const [filterStatus, setFilterStatus] = useState('');
  const [filterStaff, setFilterStaff] = useState('');
  const [searchText, setSearchText] = useState('');
  const [showAddClient, setShowAddClient] = useState(false);
  const [showAddStaff, setShowAddStaff] = useState(false);
  const [newStaffName, setNewStaffName] = useState('');
  const [newStaffEmail, setNewStaffEmail] = useState('');
  const [newClient, setNewClient] = useState({
    customer_name: '', customer_id: '', customer_type: 'Individual',
    gst_frequency: '', assigned_to: '', notes: '', job_type: 'Income Tax Return',
  });
  const [uploadProgress, setUploadProgress] = useState('');

  const fetchJobs = useCallback(async () => {
    try {
      const params = {};
      if (filterStatus) params.status = filterStatus;
      if (filterStaff) params.assigned_to = filterStaff;
      if (searchText) params.search = searchText;
      const res = await axios.get(`${API_URL}/jobs`, { params });
      setJobs(res.data.jobs);
      setCounts(res.data.counts);
    } catch (err) {
      console.error('Failed to fetch jobs:', err);
    }
  }, [filterStatus, filterStaff, searchText]);

  const fetchStaff = async () => {
    try {
      const res = await axios.get(`${API_URL}/staff`);
      setStaff(res.data.staff);
    } catch (err) {
      console.error('Failed to fetch staff:', err);
    }
  };

  useEffect(() => { fetchJobs(); fetchStaff(); }, [fetchJobs]);

  const handleUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setLoading(true);
    setUploadProgress('Uploading and processing...');
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await axios.post(`${API_URL}/jobs/upload`, formData);
      setUploadProgress(`Imported ${res.data.imported} clients (${res.data.skipped} skipped)`);
      fetchJobs();
      setTimeout(() => setUploadProgress(''), 5000);
    } catch (err) {
      setUploadProgress('Upload failed: ' + (err.response?.data?.detail || err.message));
    } finally {
      setLoading(false);
      e.target.value = '';
    }
  };

  const updateJob = async (jobId, field, value) => {
    try {
      await axios.put(`${API_URL}/jobs/${jobId}`, { [field]: value });
      fetchJobs();
    } catch (err) {
      alert('Failed to update: ' + err.message);
    }
  };

  const archiveJob = async (jobId, name) => {
    if (!window.confirm(`Archive "${name}"? This will hide the client from the active list.`)) return;
    try {
      await axios.put(`${API_URL}/jobs/${jobId}/archive`);
      fetchJobs();
    } catch (err) {
      alert('Failed to archive: ' + err.message);
    }
  };

  const addNewClient = async () => {
    if (!newClient.customer_name.trim()) { alert('Client name is required'); return; }
    try {
      await axios.post(`${API_URL}/jobs`, newClient);
      setShowAddClient(false);
      setNewClient({ customer_name: '', customer_id: '', customer_type: 'Individual', gst_frequency: '', assigned_to: '', notes: '', job_type: 'Income Tax Return' });
      fetchJobs();
    } catch (err) {
      alert('Failed to add: ' + (err.response?.data?.detail || err.message));
    }
  };

  const addNewStaff = async () => {
    if (!newStaffName.trim()) return;
    try {
      await axios.post(`${API_URL}/staff`, { name: newStaffName, email: newStaffEmail });
      setNewStaffName('');
      setNewStaffEmail('');
      setShowAddStaff(false);
      fetchStaff();
    } catch (err) {
      alert('Failed to add staff: ' + err.message);
    }
  };

  const notifyStaff = async (jobId, jobName) => {
    try {
      const res = await axios.post(`${API_URL}/jobs/${jobId}/notify`);
      alert(`Email sent to ${res.data.notified} for "${jobName}"`);
    } catch (err) {
      alert('Failed to send: ' + (err.response?.data?.detail || err.message));
    }
  };

  const isOverdueGST = (job) => {
    if (!job.next_gst_due) return false;
    return new Date(job.next_gst_due) < new Date();
  };

  const formatDate = (d) => {
    if (!d) return '—';
    try {
      return new Date(d).toLocaleDateString('en-NZ', { day: 'numeric', month: 'short', year: 'numeric' });
    } catch { return d; }
  };

  return (
    <div className="tab-content">
      {/* Header Controls */}
      <div className="card" style={{ marginBottom: '16px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '14px' }}>
          <h2 style={{ margin: 0, fontSize: '18px', color: '#333' }}>Job Management</h2>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <label className="btn btn-primary btn-sm" style={{ cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}>
              <FiUpload /> Import Clients
              <input type="file" accept=".xlsx,.xls,.csv" onChange={handleUpload} style={{ display: 'none' }} />
            </label>
            <button className="btn btn-sm" style={{ background: '#13B5EA', color: 'white', border: 'none', borderRadius: '8px', padding: '8px 14px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }} onClick={() => setShowAddClient(true)}>
              <FiPlus /> New Client
            </button>
            <button className="btn btn-sm" style={{ background: '#f0f0f0', color: '#333', border: '1px solid #ddd', borderRadius: '8px', padding: '8px 14px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }} onClick={() => setShowAddStaff(true)}>
              <FiUserPlus /> Staff
            </button>
          </div>
        </div>

        {uploadProgress && (
          <div style={{ background: '#e8f4fd', padding: '10px 14px', borderRadius: '8px', fontSize: '13px', color: '#0078C8', marginBottom: '12px' }}>
            {uploadProgress}
          </div>
        )}

        {/* Status Counts */}
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '14px' }}>
          {[
            { label: 'All', value: '', count: counts.total },
            { label: 'New', value: 'New', count: counts.new },
            { label: 'WIP-High', value: 'WIP-High Priority', count: counts.wip_high },
            { label: 'WIP-Low', value: 'WIP-Low Priority', count: counts.wip_low },
            { label: 'In Review', value: 'In Review', count: counts.in_review },
            { label: 'Revision', value: 'Revision Needed', count: counts.revision },
            { label: 'Awaiting Docs', value: 'Awaiting Client Documents', count: counts.awaiting_docs },
            { label: 'Complete', value: 'Complete', count: counts.complete },
          ].map(s => (
            <button
              key={s.value}
              onClick={() => setFilterStatus(s.value)}
              style={{
                padding: '6px 12px',
                borderRadius: '20px',
                border: filterStatus === s.value ? '2px solid #333' : '1px solid #ddd',
                background: filterStatus === s.value ? (STATUS_COLORS[s.value] || '#333') : '#f8f8f8',
                color: filterStatus === s.value ? 'white' : '#555',
                cursor: 'pointer',
                fontSize: '12px',
                fontWeight: '600',
              }}
            >
              {s.label} ({s.count || 0})
            </button>
          ))}
        </div>

        {/* Filters */}
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: '200px', position: 'relative' }}>
            <FiSearch style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#aaa' }} />
            <input
              type="text"
              placeholder="Search clients..."
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              style={{ width: '100%', padding: '10px 12px 10px 36px', borderRadius: '8px', border: '1px solid #ddd', fontSize: '14px', boxSizing: 'border-box' }}
            />
          </div>
          <select
            value={filterStaff}
            onChange={(e) => setFilterStaff(e.target.value)}
            style={{ padding: '10px 12px', borderRadius: '8px', border: '1px solid #ddd', fontSize: '14px', minWidth: '160px' }}
          >
            <option value="">All Staff</option>
            {staff.map(s => <option key={s.id} value={s.name}>{s.name}</option>)}
          </select>
        </div>
      </div>

      {/* Add Client Modal */}
      {showAddClient && (
        <div className="card" style={{ marginBottom: '16px', border: '2px solid #13B5EA' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
            <h3 style={{ margin: 0, fontSize: '16px' }}>Add New Client</h3>
            <button onClick={() => setShowAddClient(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '18px' }}><FiX /></button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
            <div className="form-group" style={{ marginBottom: '0' }}>
              <label style={{ fontSize: '12px' }}>Client Name *</label>
              <input type="text" value={newClient.customer_name} onChange={(e) => setNewClient({...newClient, customer_name: e.target.value})} placeholder="e.g. John Smith" style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid #ddd', width: '100%', boxSizing: 'border-box' }} />
            </div>
            <div className="form-group" style={{ marginBottom: '0' }}>
              <label style={{ fontSize: '12px' }}>IRD Number</label>
              <input type="text" value={newClient.customer_id} onChange={(e) => setNewClient({...newClient, customer_id: e.target.value})} placeholder="e.g. 123-456-789" style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid #ddd', width: '100%', boxSizing: 'border-box' }} />
            </div>
            <div className="form-group" style={{ marginBottom: '0' }}>
              <label style={{ fontSize: '12px' }}>Entity Type</label>
              <select value={newClient.customer_type} onChange={(e) => setNewClient({...newClient, customer_type: e.target.value})} style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid #ddd', width: '100%' }}>
                <option>Individual</option><option>Company</option><option>Trust</option><option>Partnership</option>
              </select>
            </div>
            <div className="form-group" style={{ marginBottom: '0' }}>
              <label style={{ fontSize: '12px' }}>GST Frequency</label>
              <select value={newClient.gst_frequency} onChange={(e) => setNewClient({...newClient, gst_frequency: e.target.value})} style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid #ddd', width: '100%' }}>
                <option value="">None</option><option>Monthly</option><option>Two Monthly Odd</option><option>Six Monthly Mar/Sep</option>
              </select>
            </div>
            <div className="form-group" style={{ marginBottom: '0' }}>
              <label style={{ fontSize: '12px' }}>Assign To</label>
              <select value={newClient.assigned_to} onChange={(e) => setNewClient({...newClient, assigned_to: e.target.value})} style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid #ddd', width: '100%' }}>
                <option value="">Unassigned</option>
                {staff.map(s => <option key={s.id} value={s.name}>{s.name}</option>)}
              </select>
            </div>
            <div className="form-group" style={{ marginBottom: '0' }}>
              <label style={{ fontSize: '12px' }}>Job Type</label>
              <select value={newClient.job_type} onChange={(e) => setNewClient({...newClient, job_type: e.target.value})} style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid #ddd', width: '100%' }}>
                <option>Income Tax Return</option><option>GST Return</option><option>Financial Statements</option><option>Other</option>
              </select>
            </div>
          </div>
          <div className="form-group" style={{ marginTop: '10px', marginBottom: '0' }}>
            <label style={{ fontSize: '12px' }}>Notes</label>
            <input type="text" value={newClient.notes} onChange={(e) => setNewClient({...newClient, notes: e.target.value})} placeholder="Optional notes..." style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid #ddd', width: '100%', boxSizing: 'border-box' }} />
          </div>
          <button onClick={addNewClient} style={{ marginTop: '12px', background: '#13B5EA', color: 'white', border: 'none', borderRadius: '8px', padding: '10px 20px', cursor: 'pointer', fontWeight: '600' }}>
            <FiPlus style={{ marginRight: '4px' }} /> Add Client
          </button>
        </div>
      )}

      {/* Add Staff Modal */}
      {showAddStaff && (
        <div className="card" style={{ marginBottom: '16px', border: '2px solid #c9a84c' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
            <h3 style={{ margin: 0, fontSize: '16px' }}>Manage Staff</h3>
            <button onClick={() => setShowAddStaff(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '18px' }}><FiX /></button>
          </div>
          <div style={{ marginBottom: '10px' }}>
            {staff.map(s => (
              <div key={s.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px', background: '#f8f8f8', borderRadius: '6px', marginBottom: '6px' }}>
                <div>
                  <span style={{ fontWeight: '600' }}><FiUser style={{ marginRight: '6px' }} />{s.name}</span>
                  {s.email && <span style={{ fontSize: '12px', color: '#888', marginLeft: '8px' }}>{s.email}</span>}
                </div>
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <input type="text" value={newStaffName} onChange={(e) => setNewStaffName(e.target.value)} placeholder="Name..." style={{ flex: 1, minWidth: '120px', padding: '8px 12px', borderRadius: '8px', border: '1px solid #ddd' }} />
            <input type="email" value={newStaffEmail} onChange={(e) => setNewStaffEmail(e.target.value)} placeholder="Email..." style={{ flex: 1, minWidth: '160px', padding: '8px 12px', borderRadius: '8px', border: '1px solid #ddd' }} onKeyDown={(e) => e.key === 'Enter' && addNewStaff()} />
            <button onClick={addNewStaff} style={{ background: '#c9a84c', color: 'white', border: 'none', borderRadius: '8px', padding: '8px 16px', cursor: 'pointer' }}><FiPlus /> Add</button>
          </div>
        </div>
      )}

      {/* Jobs List */}
      {loading ? (
        <div className="card"><p style={{ textAlign: 'center', color: '#888' }}>Loading...</p></div>
      ) : jobs.length === 0 ? (
        <div className="card">
          <div style={{ textAlign: 'center', padding: '40px 20px', color: '#888' }}>
            <FiFilter size={40} style={{ marginBottom: '12px', opacity: 0.3 }} />
            <h3>No jobs found</h3>
            <p>Import a client list or add clients manually to get started.</p>
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {jobs.map(job => (
            <div key={job.id} className="card" style={{ padding: '12px 16px', borderLeft: `4px solid ${STATUS_COLORS[job.status] || '#ddd'}` }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px', flexWrap: 'wrap' }}>
                {/* Left: Client Info */}
                <div style={{ flex: 1, minWidth: '200px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                    <strong style={{ fontSize: '14px' }}>{job.customer_name}</strong>
                    <span style={{ fontSize: '11px', background: '#f0f0f0', padding: '2px 8px', borderRadius: '10px', color: '#666' }}>{job.customer_type}</span>
                    {job.overdue_inc === 'Yes' && <span style={{ fontSize: '10px', background: '#fce4ec', color: '#c62828', padding: '2px 6px', borderRadius: '10px', fontWeight: '600' }}>INC Overdue</span>}
                    {job.overdue_gst === 'Yes' && <span style={{ fontSize: '10px', background: '#fff3cd', color: '#856404', padding: '2px 6px', borderRadius: '10px', fontWeight: '600' }}>GST Overdue</span>}
                    {isOverdueGST(job) && <span style={{ fontSize: '10px', background: '#dc3545', color: 'white', padding: '2px 6px', borderRadius: '10px', fontWeight: '600' }}><FiAlertTriangle size={10} /> GST Due!</span>}
                  </div>
                  <div style={{ fontSize: '12px', color: '#888', display: 'flex', gap: '14px', flexWrap: 'wrap' }}>
                    {job.customer_id && <span>IRD: {job.customer_id}</span>}
                    {job.gst_frequency && <span>GST: {job.gst_frequency}</span>}
                    {job.next_gst_due && <span><FiCalendar size={10} /> Next GST: {formatDate(job.next_gst_due)}</span>}
                    {job.lodgement_date && <span>Lodged: {formatDate(job.lodgement_date)}</span>}
                  </div>
                  </div>

                {/* Right: Controls */}
                <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
                  <select
                    value={job.status}
                    onChange={(e) => updateJob(job.id, 'status', e.target.value)}
                    style={{
                      padding: '6px 10px', borderRadius: '6px', fontSize: '12px', fontWeight: '600',
                      border: `1px solid ${STATUS_COLORS[job.status] || '#ddd'}`,
                      color: STATUS_COLORS[job.status] || '#333',
                      background: 'white', cursor: 'pointer', minWidth: '130px',
                    }}
                  >
                    <option value="New">New</option>
                    <option value="WIP-High Priority">WIP-High Priority</option>
                    <option value="WIP-Low Priority">WIP-Low Priority</option>
                    <option value="In Review">In Review</option>
                    <option value="Awaiting Client Documents">Awaiting Client Documents</option>
                    <option value="Revision Needed">Revision Needed</option>
                    <option value="Complete">Complete</option>
                  </select>
                  <select
                    value={job.assigned_to || ''}
                    onChange={(e) => updateJob(job.id, 'assigned_to', e.target.value)}
                    style={{ padding: '6px 10px', borderRadius: '6px', fontSize: '12px', border: '1px solid #ddd', background: job.assigned_to ? '#e8f4fd' : '#fff8e1', cursor: 'pointer', minWidth: '120px' }}
                  >
                    <option value="">Unassigned</option>
                    {staff.map(s => <option key={s.id} value={s.name}>{s.name}</option>)}
                  </select>
                  <select
                    value={job.job_type || ''}
                    onChange={(e) => updateJob(job.id, 'job_type', e.target.value)}
                    style={{ padding: '6px 10px', borderRadius: '6px', fontSize: '12px', border: '1px solid #ddd', background: job.job_type ? '#f0f4f8' : '#fff', cursor: 'pointer', minWidth: '110px', color: '#333' }}
                  >
                    <option value="">No Task</option>
                    <option value="EOY">EOY</option>
                    <option value="GST Return">GST Return</option>
                    <option value="Income Tax Return">Income Tax Return</option>
                    <option value="Financial Statements">Financial Statements</option>
                    <option value="BAS/ICA">BAS/ICA</option>
                    <option value="Provisional Tax">Provisional Tax</option>
                    <option value="Other">Other</option>
                  </select>
                  <select
                    value={job.tax_year || ''}
                    onChange={(e) => updateJob(job.id, 'tax_year', e.target.value)}
                    style={{ padding: '6px 10px', borderRadius: '6px', fontSize: '12px', border: '1px solid #ddd', background: job.tax_year ? '#fdf8e8' : '#fff', cursor: 'pointer', minWidth: '100px', color: '#333' }}
                  >
                    <option value="">Year</option>
                    <option value="FY2022">FY2022</option>
                    <option value="FY2023">FY2023</option>
                    <option value="FY2024">FY2024</option>
                    <option value="FY2025">FY2025</option>
                    <option value="FY2026">FY2026</option>
                    <option value="FY2027">FY2027</option>
                    <option value="FY2022-2024">FY2022-2024</option>
                    <option value="FY2023-2025">FY2023-2025</option>
                    <option value="FY2024-2026">FY2024-2026</option>
                    <option value="FY2025-2027">FY2025-2027</option>
                  </select>
                  <select
                    value={job.gst_period || ''}
                    onChange={(e) => updateJob(job.id, 'gst_period', e.target.value)}
                    style={{ padding: '6px 10px', borderRadius: '6px', fontSize: '12px', border: '1px solid #ddd', background: job.gst_period ? '#e8f4fd' : '#fff', cursor: 'pointer', minWidth: '110px', color: '#333' }}
                  >
                    <option value="">GST Period</option>
                    <optgroup label="2-Monthly (Even - ends Feb/Apr/Jun/Aug/Oct/Dec)">
                      <option value="Jan-Feb 2026">Jan–Feb 2026</option>
                      <option value="Mar-Apr 2026">Mar–Apr 2026</option>
                      <option value="May-Jun 2026">May–Jun 2026</option>
                      <option value="Jul-Aug 2026">Jul–Aug 2026</option>
                      <option value="Sep-Oct 2026">Sep–Oct 2026</option>
                      <option value="Nov-Dec 2026">Nov–Dec 2026</option>
                      <option value="Jan-Feb 2027">Jan–Feb 2027</option>
                      <option value="Mar-Apr 2027">Mar–Apr 2027</option>
                    </optgroup>
                    <optgroup label="2-Monthly (Odd - ends Jan/Mar/May/Jul/Sep/Nov)">
                      <option value="Dec-Jan 2026">Dec 2025–Jan 2026</option>
                      <option value="Feb-Mar 2026">Feb–Mar 2026</option>
                      <option value="Apr-May 2026">Apr–May 2026</option>
                      <option value="Jun-Jul 2026">Jun–Jul 2026</option>
                      <option value="Aug-Sep 2026">Aug–Sep 2026</option>
                      <option value="Oct-Nov 2026">Oct–Nov 2026</option>
                      <option value="Dec-Jan 2027">Dec 2026–Jan 2027</option>
                      <option value="Feb-Mar 2027">Feb–Mar 2027</option>
                    </optgroup>
                    <optgroup label="6-Monthly (ends Mar/Sep)">
                      <option value="6M Oct25-Mar26">Oct 2025–Mar 2026</option>
                      <option value="6M Apr-Sep 2026">Apr–Sep 2026</option>
                      <option value="6M Oct26-Mar27">Oct 2026–Mar 2027</option>
                    </optgroup>
                    <optgroup label="6-Monthly (ends Jan/Jul)">
                      <option value="6M Aug25-Jan26">Aug 2025–Jan 2026</option>
                      <option value="6M Feb-Jul 2026">Feb–Jul 2026</option>
                      <option value="6M Aug26-Jan27">Aug 2026–Jan 2027</option>
                    </optgroup>
                    <optgroup label="Monthly">
                      <option value="Jan 2026">Jan 2026</option>
                      <option value="Feb 2026">Feb 2026</option>
                      <option value="Mar 2026">Mar 2026</option>
                      <option value="Apr 2026">Apr 2026</option>
                      <option value="May 2026">May 2026</option>
                      <option value="Jun 2026">Jun 2026</option>
                      <option value="Jul 2026">Jul 2026</option>
                      <option value="Aug 2026">Aug 2026</option>
                      <option value="Sep 2026">Sep 2026</option>
                      <option value="Oct 2026">Oct 2026</option>
                      <option value="Nov 2026">Nov 2026</option>
                      <option value="Dec 2026">Dec 2026</option>
                    </optgroup>
                    <optgroup label="N/A">
                      <option value="N/A">N/A</option>
                    </optgroup>
                  </select>
                  <button
                    onClick={() => archiveJob(job.id, job.customer_name)}
                    title="Archive client"
                    style={{ padding: '6px 8px', borderRadius: '6px', border: '1px solid #ddd', background: '#f8f8f8', cursor: 'pointer', color: '#888' }}
                  >
                    <FiArchive size={14} />
                  </button>
                  <button
                    onClick={() => notifyStaff(job.id, job.customer_name)}
                    title="Email assigned staff"
                    disabled={!job.assigned_to}
                    style={{ padding: '6px 8px', borderRadius: '6px', border: '1px solid #13B5EA', background: job.assigned_to ? '#e8f4fd' : '#f0f0f0', cursor: job.assigned_to ? 'pointer' : 'not-allowed', color: job.assigned_to ? '#0078C8' : '#ccc' }}
                  >
                    <FiMail size={14} />
                  </button>
                </div>
              </div>
              {/* Notes row */}
              <div style={{ marginTop: '6px' }}>
                <input
                  type="text"
                  placeholder="Add notes..."
                  defaultValue={job.notes || ''}
                  onBlur={(e) => { if (e.target.value !== (job.notes || '')) updateJob(job.id, 'notes', e.target.value); }}
                  style={{ width: '100%', padding: '6px 10px', borderRadius: '6px', border: '1px solid #eee', fontSize: '12px', color: '#555', boxSizing: 'border-box', background: '#fafafa' }}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default JobsTab;
