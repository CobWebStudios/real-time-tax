import React from 'react';
import { FiUploadCloud, FiHash, FiClock, FiDollarSign, FiBriefcase } from 'react-icons/fi';

function Navigation({ activeTab, setActiveTab, calculationsCount }) {
  return (
    <nav className="nav">
      <button
        className={`nav-tab ${activeTab === 'jobs' ? 'active' : ''}`}
        onClick={() => setActiveTab('jobs')}
      >
        <FiBriefcase />
        Jobs
      </button>
      <button
        className={`nav-tab ${activeTab === 'prosaic' ? 'active' : ''}`}
        onClick={() => setActiveTab('prosaic')}
      >
        <FiDollarSign />
        Prosaic
      </button>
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
        History ({calculationsCount})
      </button>
    </nav>
  );
}

export default Navigation;
