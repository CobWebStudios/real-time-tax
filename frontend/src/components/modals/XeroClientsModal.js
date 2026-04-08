import React from 'react';
import { FiX, FiCheckCircle } from 'react-icons/fi';

function XeroClientsModal({
  show,
  onClose,
  clients,
  setClients,
  selectedClients,
  onToggleSelection,
  onSelectAll,
  onImport,
  loading
}) {
  if (!show) return null;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2>Xero Clients</h2>
          <button className="btn-icon" onClick={onClose}>
            <FiX />
          </button>
        </div>

        <div className="modal-actions">
          <button className="btn-link" onClick={onSelectAll}>
            <input
              type="checkbox"
              checked={selectedClients.size === clients.length}
              readOnly
            />
            Select All ({clients.length})
          </button>
          {selectedClients.size > 0 && (
            <button className="btn btn-primary btn-sm" onClick={onImport} disabled={loading}>
              {loading ? 'Importing...' : <><FiCheckCircle /> Calculate ({selectedClients.size})</>}
            </button>
          )}
        </div>

        <div className="modal-content">
          {clients.map((client) => (
            <div
              key={client.id}
              className={`xero-client-card ${selectedClients.has(client.id) ? 'selected' : ''}`}
              onClick={() => onToggleSelection(client.id)}
            >
              <div className="xero-client-header">
                <input
                  type="checkbox"
                  checked={selectedClients.has(client.id)}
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
                      const newClients = clients.map(c =>
                        c.id === client.id
                          ? {...c, financials: {...c.financials, profit: parseFloat(e.target.value) || 0}}
                          : c
                      );
                      setClients(newClients);
                    }}
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default XeroClientsModal;
