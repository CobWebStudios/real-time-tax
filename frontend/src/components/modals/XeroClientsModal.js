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
              checked={selectedClients.size === clients.length && clients.length > 0}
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

        <p className="modal-hint" style={{ padding: '0 20px', fontSize: '13px', color: '#666', margin: '4px 0 8px' }}>
          Showing {clients.length} client contacts (revenue/expense accounts filtered out). Enter email and profit for each client.
        </p>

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
                  {client.contact_name && <span style={{ fontSize: '12px', color: '#888' }}>{client.contact_name}</span>}
                </div>
                <span className="industry-badge">{client.industry}</span>
              </div>

              <div className="xero-client-inputs" onClick={(e) => e.stopPropagation()}>
                <div className="xero-input-row">
                  <label>Email:</label>
                  <input
                    type="email"
                    placeholder="client@example.com"
                    value={client.email || ''}
                    onChange={(e) => {
                      const newClients = clients.map(c =>
                        c.id === client.id
                          ? {...c, email: e.target.value}
                          : c
                      );
                      setClients(newClients);
                    }}
                    style={{
                      flex: 1,
                      padding: '6px 10px',
                      border: '1px solid #ddd',
                      borderRadius: '6px',
                      fontSize: '13px',
                      backgroundColor: client.email ? '#fff' : '#fff8e1'
                    }}
                  />
                </div>
                <div className="xero-input-row">
                  <label>Profit (NZD):</label>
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
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default XeroClientsModal;
