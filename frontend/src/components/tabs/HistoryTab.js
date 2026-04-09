import React from 'react';
import { FiMail, FiTrash2, FiSend, FiFileText } from 'react-icons/fi';
import { formatCurrency, formatDate, getProfitPeriodLabel } from '../../utils/formatters';

const formatAsOfLabel = (calc) => {
  if (calc.as_of_date) {
    const d = new Date(calc.as_of_date + 'T00:00:00');
    const formatted = d.toLocaleDateString('en-NZ', { day: 'numeric', month: 'long', year: 'numeric' });
    return `Profit to ${formatted}:`;
  }
  return `${getProfitPeriodLabel()}:`;
};

function HistoryTab({
  calculations,
  selectedForEmail,
  onToggleEmailSelection,
  onSelectAllForEmail,
  onSendBulkEmails,
  onEmailPreview,
  onDeleteCalculation,
  onDeleteAllCalculations
}) {
  return (
    <div className="tab-content">
      {calculations.length > 0 && (
        <div className="bulk-actions">
          <button className="btn-link" onClick={onSelectAllForEmail}>
            <input
              type="checkbox"
              checked={selectedForEmail.size === calculations.filter(c => !c.email_sent).length && calculations.filter(c => !c.email_sent).length > 0}
              readOnly
            />
            Select All Unsent
          </button>
          <div className="bulk-actions-right">
            {selectedForEmail.size > 0 && (
              <button className="btn btn-outlook btn-sm" onClick={onSendBulkEmails}>
                <FiSend /> Send ({selectedForEmail.size})
              </button>
            )}
            <button className="btn btn-danger btn-sm" onClick={onDeleteAllCalculations}>
              <FiTrash2 /> Delete All
            </button>
          </div>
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
                    onChange={() => !calc.email_sent && onToggleEmailSelection(calc.id)}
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
                  <span>{formatAsOfLabel(calc)}</span>
                  <span>{formatCurrency(calc.profit)}</span>
                </div>
                <div className="detail-row">
                  <span>Total Tax & Levies:</span>
                  <span className="danger">{formatCurrency(calc.total_deductions)}</span>
                </div>
                {calc.total_tax_paid > 0 && (
                  <>
                    <div className="detail-row">
                      <span>Tax Already Paid:</span>
                      <span style={{ color: '#1565c0' }}>-{formatCurrency(calc.total_tax_paid)}</span>
                    </div>
                    <div className="detail-row" style={{ fontWeight: 600 }}>
                      <span>{calc.residual_tax > 0 ? 'Tax Still Due:' : 'Refund Expected:'}</span>
                      <span className={calc.residual_tax > 0 ? 'danger' : 'success'}>
                        {formatCurrency(Math.abs(calc.residual_tax))}
                      </span>
                    </div>
                  </>
                )}
                <div className="detail-row spending-row">
                  <span>Spending Money:</span>
                  <span className="success">{formatCurrency(calc.after_tax_income)}</span>
                </div>
                <div className="detail-row weekly-row">
                  <span>Weekly Spending:</span>
                  <span className="success">{formatCurrency(calc.after_tax_income / 52)}/wk</span>
                </div>
              </div>

              <div className="calc-footer">
                <span className="date">{formatDate(calc.created_at)}</span>
                <div className="actions">
                  <button className="btn-icon" onClick={() => onEmailPreview(calc)}>
                    <FiMail />
                  </button>
                  <button className="btn-icon danger" onClick={() => onDeleteCalculation(calc.id)}>
                    <FiTrash2 />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default HistoryTab;
