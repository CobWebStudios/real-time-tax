import React from 'react';
import { FiX, FiSend } from 'react-icons/fi';

function EmailPreviewModal({ show, onClose, preview, emailStatus, onSend, loading }) {
  if (!show || !preview) return null;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2>Email Preview</h2>
          <button className="btn-icon" onClick={onClose}>
            <FiX />
          </button>
        </div>

        <div className="modal-content">
          <div className="email-header-row">
            <span className="label">To:</span>
            <span>{preview.to_name} ({preview.to})</span>
          </div>
          <div className="email-header-row">
            <span className="label">Subject:</span>
            <span>{preview.subject}</span>
          </div>

          <div className="email-body">
            <h4>Email Content:</h4>
            <div className="email-preview-box">
              <pre>{preview.body_text}</pre>
            </div>
          </div>

          <div className={`email-status-notice ${emailStatus?.configured ? 'success' : 'warning'}`}>
            {emailStatus?.configured
              ? `\u2713 Email will be sent from: ${emailStatus.from_address}`
              : '\u26A0 Email sending is not configured'
            }
          </div>

          <button
            className="btn btn-outlook"
            onClick={onSend}
            disabled={loading}
          >
            {loading ? 'Sending...' : <><FiSend /> Send Email</>}
          </button>
        </div>
      </div>
    </div>
  );
}

export default EmailPreviewModal;
