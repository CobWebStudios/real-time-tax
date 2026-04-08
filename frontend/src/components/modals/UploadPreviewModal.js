import React from 'react';
import { FiX, FiCheckCircle } from 'react-icons/fi';
import { formatCurrency } from '../../utils/formatters';

function UploadPreviewModal({ show, onClose, data, onProcess, loading }) {
  if (!show) return null;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2>Upload Preview</h2>
          <button className="btn-icon" onClick={onClose}>
            <FiX />
          </button>
        </div>

        <div className="modal-content">
          <p className="preview-count">{data.length} client(s) found</p>

          {data.map((client, index) => (
            <div key={index} className="preview-item">
              <strong>{client.client_name}</strong>
              <span>{client.client_email}</span>
              <span className="profit">{formatCurrency(client.profit)}</span>
            </div>
          ))}

          <button
            className="btn btn-primary"
            onClick={onProcess}
            disabled={loading}
          >
            {loading ? 'Processing...' : <><FiCheckCircle /> Calculate All Taxes</>}
          </button>
        </div>
      </div>
    </div>
  );
}

export default UploadPreviewModal;
