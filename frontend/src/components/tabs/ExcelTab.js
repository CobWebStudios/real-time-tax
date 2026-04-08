import React from 'react';
import { FiDownload, FiUploadCloud } from 'react-icons/fi';

function ExcelTab({ onDownloadTemplate, onFileUpload }) {
  return (
    <div className="tab-content">
      <div className="card">
        <h2>Upload Client Data</h2>
        <p className="text-gray">
          Download the Excel template, fill in your client data, then upload to calculate taxes.
        </p>

        <button className="btn btn-outline" onClick={onDownloadTemplate}>
          <FiDownload /> Download Excel Template
        </button>

        <div className="divider"></div>

        <label className="btn btn-primary upload-btn">
          <FiUploadCloud /> Upload Excel File
          <input
            type="file"
            accept=".xlsx,.xls"
            onChange={onFileUpload}
            style={{ display: 'none' }}
          />
        </label>

        <p className="hint">Supported formats: .xlsx, .xls</p>
      </div>
    </div>
  );
}

export default ExcelTab;
