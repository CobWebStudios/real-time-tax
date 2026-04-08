import React from 'react';
import { FiDownload, FiCheckCircle, FiLink, FiFileText } from 'react-icons/fi';

function XeroTab({ xeroStatus, loading, taxBrackets, onConnectXero, onDisconnectXero, onFetchClients }) {
  return (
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
            <span>\u2139\uFE0F</span> Demo Mode - Using sample data
          </div>
        )}

        {xeroStatus?.connected ? (
          <div className="xero-connected">
            <div className="status-badge success">
              <FiCheckCircle /> Connected
            </div>
            <button className="btn btn-xero" onClick={onFetchClients} disabled={loading}>
              {loading ? 'Loading...' : <><FiDownload /> Fetch Clients</>}
            </button>
            <button className="btn-link danger" onClick={onDisconnectXero}>
              Disconnect
            </button>
          </div>
        ) : (
          <div className="xero-buttons">
            <button className="btn btn-xero" onClick={() => onConnectXero(false)} disabled={loading}>
              {loading ? 'Connecting...' : <><FiLink /> Connect to Xero</>}
            </button>
            <button className="btn btn-outline-xero" onClick={() => onConnectXero(true)} disabled={loading}>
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
  );
}

export default XeroTab;
