import React from 'react';
import { FiX, FiCheckCircle } from 'react-icons/fi';
import { formatCurrency } from '../../utils/formatters';

function UploadPreviewModal({ show, onClose, data, onProcess, loading }) {
  if (!show) return null;

  const hasAnyTaxPaid = data.some(c => (c.provisional_tax || 0) > 0 || (c.withholding_tax || 0) > 0);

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

          {data.map((client, index) => {
            const taxPaid = (client.provisional_tax || 0) + (client.withholding_tax || 0);
            return (
              <div key={index} className="preview-item-detailed">
                <div className="preview-item-main">
                  <strong>{client.client_name}</strong>
                  <span className="preview-email">{client.client_email}</span>
                </div>
                <div className="preview-item-amounts">
                  <div className="preview-amount">
                    <span className="preview-amount-label">Profit</span>
                    <span className="preview-amount-value">{formatCurrency(client.profit)}</span>
                  </div>
                  {taxPaid > 0 && (
                    <div className="preview-amount">
                      <span className="preview-amount-label">Tax Paid</span>
                      <span className="preview-amount-value credit">{formatCurrency(taxPaid)}</span>
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {hasAnyTaxPaid && (
            <p style={{ fontSize: '13px', color: '#1565c0', margin: '10px 0' }}>
              Provisional tax and withholding tax will be deducted from total tax to calculate residual tax.
            </p>
          )}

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
