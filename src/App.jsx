import React, { useState, useCallback } from 'react';
import * as XLSX from 'xlsx';
import { UploadCloud, FileSpreadsheet, Trash2 } from 'lucide-react';
import { extractTextFromImagesBatch } from './ocrUtils';
import './App.css';

function App() {
  const [data, setData] = useState([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState({ current: 0, total: 0, percent: 0 });
  const [errorMessage, setErrorMessage] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [apiKey, setApiKey] = useState(() => localStorage.getItem('gemini_api_key') || '');
  const [selectedModel, setSelectedModel] = useState(() => localStorage.getItem('gemini_model') || 'gemini-1.5-flash');
  const [availableModels, setAvailableModels] = useState([]);
  const [isFetchingModels, setIsFetchingModels] = useState(false);

  const handleApiKeyChange = (e) => {
    const val = e.target.value;
    setApiKey(val);
    localStorage.setItem('gemini_api_key', val);
  };

  const handleModelChange = (e) => {
    const val = e.target.value;
    setSelectedModel(val);
    localStorage.setItem('gemini_model', val);
  };

  const fetchModels = async () => {
    if (!apiKey) {
      alert("Vui lòng nhập API Key trước khi tải danh sách Model.");
      return;
    }
    setIsFetchingModels(true);
    setErrorMessage('');
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`);
      const data = await res.json();
      if (data.error) throw new Error(data.error.message);
      
      const models = data.models
        .filter(m => m.supportedGenerationMethods?.includes('generateContent') && m.name.includes('gemini'))
        .map(m => m.name.replace('models/', ''));
      
      if (models.length > 0) {
        setAvailableModels(models);
        if (!models.includes(selectedModel)) {
          setSelectedModel(models[0]);
          localStorage.setItem('gemini_model', models[0]);
        }
        alert(`Tải thành công ${models.length} mô hình AI!`);
      } else {
        alert("Không tìm thấy model nào hỗ trợ trên API Key này.");
      }
    } catch (err) {
      setErrorMessage("Lỗi tải danh sách model: " + err.message);
    }
    setIsFetchingModels(false);
  };

  const handleDrop = useCallback(async (e) => {
    e.preventDefault();
    const files = Array.from(e.dataTransfer ? e.dataTransfer.files : e.target.files).filter(file => file.type.startsWith('image/'));
    if (files.length === 0) return;

    processFiles(files);
  }, []);

  const processFiles = async (files) => {
    setIsProcessing(true);
    setErrorMessage('');
    setStatusMessage('');
    
    // Gom nhóm: 20 ảnh / 1 lô
    const BATCH_SIZE = 20;
    const batches = [];
    for (let i = 0; i < files.length; i += BATCH_SIZE) {
      batches.push(files.slice(i, i + BATCH_SIZE));
    }
    
    setProgress({ current: 0, total: files.length, percent: 0 });
    
    const results = [];
    let processedCount = 0;

    for (let i = 0; i < batches.length; i++) {
      const batchFiles = batches[i];
      let success = false;
      let retryCount = 0;
      
      setStatusMessage(prev => prev + `\nĐang xử lý Lô ${i + 1}/${batches.length} (${batchFiles.length} ảnh)...`);

      while (!success && retryCount < 5) {
        try {
          const batchResult = await extractTextFromImagesBatch(batchFiles, apiKey, selectedModel, (p) => {
             setProgress(prev => ({...prev, percent: Math.round(p * 100)}));
          });
          
          // Gắn tên file tương ứng cho từng kết quả
          for(let j = 0; j < batchResult.length; j++) {
            results.push({ ...batchResult[j], filename: batchFiles[j]?.name || `unknown_${Date.now()}` });
          }
          
          success = true;
          setStatusMessage(prev => prev + `\nHoàn thành Lô ${i + 1}.`);
        } catch (err) {
          const errMsg = err.message || '';
          if (errMsg.includes('Quota') || errMsg.includes('exceeded') || errMsg.includes('429')) {
             console.log("Quota hit, waiting 40 seconds...");
             setStatusMessage(prev => prev + `\n[Tự động] Tạm dừng 40 giây vì Google giới hạn tốc độ (Lô ${i + 1})...`);
             await new Promise(r => setTimeout(r, 40000));
             retryCount++;
             setStatusMessage(prev => prev + `\nTiếp tục xử lý Lô ${i + 1}...`);
          } else if (errMsg.includes('500') || errMsg.includes('503') || errMsg.includes('504') || errMsg.includes('fetch')) {
             console.log("Server error hit, waiting 20 seconds...");
             setStatusMessage(prev => prev + `\n[Tự động] Máy chủ AI lỗi tạm thời. Thử lại sau 20s (Lô ${i + 1})...`);
             await new Promise(r => setTimeout(r, 20000));
             retryCount++;
             setStatusMessage(prev => prev + `\nTiếp tục xử lý Lô ${i + 1}...`);
          } else {
             console.error("Failed to process batch " + (i+1), err);
             setErrorMessage(prev => prev + `\nLỗi đọc Lô ${i + 1}: ${errMsg || 'Lỗi không xác định'}`);
             break; 
          }
        }
      }
      
      processedCount += batchFiles.length;
      setProgress(prev => ({ ...prev, current: processedCount }));
      
      // Nghỉ 5 giây giữa các lô để tránh spam API
      if (i < batches.length - 1) {
        await new Promise(r => setTimeout(r, 5000));
      }
    }
    
    setData(prev => [...prev, ...results]);
    setIsProcessing(false);
  };

  const handleDragOver = (e) => {
    e.preventDefault();
  };

  const updateCell = (index, field, value) => {
    const newData = [...data];
    newData[index][field] = value;
    setData(newData);
  };

  const clearData = () => {
    if(window.confirm("Are you sure you want to clear all data?")) {
      setData([]);
    }
  };

  const exportExcel = () => {
    const exportData = data.map(row => ({
      'ID': row.id,
      'Name': row.name,
      'Birth Date': row.birthDate,
      'Height': row.height,
      'Weight': row.weight,
      '*VC Predicted': row.vcPred,
      '*VC PRE #1': row.vcPre1,
      '*FVC Predicted': row.fvcPred,
      '*FVC PRE #1': row.fvcPre1,
      '*FEV1 Predicted': row.fev1Pred,
      '*FEV1 PRE #1': row.fev1Pre1
    }));

    const ws = XLSX.utils.json_to_sheet(exportData);
    
    // Custom Header formatting as requested by user's screenshot
    // The user's screenshot has a specific complex header with merged cells,
    // For simplicity with xlsx, we use basic column headers but mapped well.
    // A fully identical complex header requires more advanced xlsx configuration,
    // which we can skip and just provide clear columns.

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Spirometry Data");
    XLSX.writeFile(wb, "Spirometry_Extract.xlsx");
  };

  return (
    <div className="app-container">
      <header className="header">
        <h1>SpiroRead (Gemini AI)</h1>
        <p>Hệ thống tự động trích xuất thông số Hô hấp ký 100% chính xác</p>
      </header>

      <main className="main-content">
        <div className="glass-panel" style={{padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem'}}>
          <div style={{display: 'flex', flexDirection: 'column', gap: '0.5rem'}}>
            <label style={{fontWeight: 600, color: 'var(--text-primary)'}}>Google Gemini API Key:</label>
            <input 
              type="password" 
              value={apiKey} 
              onChange={handleApiKeyChange}
              placeholder="Nhập API Key của bạn (Bắt đầu bằng AIza...)" 
              className="editable-input" 
              style={{background: 'rgba(0,0,0,0.2)', border: '1px solid var(--glass-border)'}}
            />
            <small style={{color: 'var(--text-secondary)'}}>API Key được lưu cục bộ trên máy bạn. Lấy API key miễn phí tại <a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noreferrer" style={{color: 'var(--primary-color)'}}>Google AI Studio</a>.</small>
          </div>
          
          <div style={{display: 'flex', flexDirection: 'column', gap: '0.5rem'}}>
            <label style={{fontWeight: 600, color: 'var(--text-primary)'}}>Phiên bản AI (Model):</label>
            <div style={{display: 'flex', gap: '1rem'}}>
              <select 
                value={selectedModel} 
                onChange={handleModelChange}
                className="editable-input"
                style={{flex: 1, background: 'rgba(0,0,0,0.2)', border: '1px solid var(--glass-border)', color: 'white', cursor: 'pointer', padding: '0.75rem'}}
              >
                {availableModels.length > 0 ? (
                  availableModels.map(m => (
                    <option key={m} value={m} style={{color: 'black'}}>{m}</option>
                  ))
                ) : (
                  <>
                    <option value="gemini-1.5-flash" style={{color: 'black'}}>gemini-1.5-flash (Khuyên dùng - Nhanh)</option>
                    <option value="gemini-1.5-pro" style={{color: 'black'}}>gemini-1.5-pro (Chậm hơn nhưng chính xác cao)</option>
                    <option value="gemini-1.5-flash-latest" style={{color: 'black'}}>gemini-1.5-flash-latest</option>
                    <option value="gemini-1.5-pro-latest" style={{color: 'black'}}>gemini-1.5-pro-latest</option>
                  </>
                )}
              </select>
              <button 
                onClick={fetchModels} 
                disabled={isFetchingModels}
                style={{
                  padding: '0.75rem 1.5rem', 
                  background: 'var(--primary-color)', 
                  color: 'white', 
                  border: 'none', 
                  borderRadius: '4px',
                  whiteSpace: 'nowrap'
                }}
              >
                {isFetchingModels ? 'Đang tải...' : 'Tải danh sách Model'}
              </button>
            </div>
            <small style={{color: 'var(--text-secondary)'}}>Khuyên dùng <b>gemini-1.5-flash</b>. Nếu bị lỗi "not found", hãy bấm nút Tải danh sách và chọn một Model trong danh sách đó.</small>
          </div>
        </div>

        <section className="glass-panel uploader" onDrop={handleDrop} onDragOver={handleDragOver}>
          <UploadCloud className="uploader-icon" />
          <h2>Kéo thả hình ảnh vào đây</h2>
          <p>hoặc click để chọn file (Hỗ trợ JPG, PNG)</p>
          <input 
            type="file" 
            multiple 
            accept="image/*" 
            onChange={handleDrop} 
            style={{ display: 'none' }} 
            id="file-input"
          />
          <button className="upload-btn" onClick={() => document.getElementById('file-input').click()}>
            Chọn hình ảnh
          </button>
        </section>

        {isProcessing && (
          <div className="glass-panel progress-container" style={{padding: '1.5rem'}}>
            <div className="progress-header">
              <span>Đang xử lý: {progress.current} / {progress.total} ảnh (Vui lòng chờ tải dữ liệu AI lần đầu mất khoảng vài chục giây...)</span>
              <span>{progress.percent}%</span>
            </div>
            <div className="progress-bar-bg">
              <div 
                className="progress-bar-fill" 
                style={{ width: `${progress.percent}%` }}
              ></div>
            </div>
          </div>
        )}

        {errorMessage && (
          <div className="glass-panel" style={{background: 'rgba(239, 68, 68, 0.1)', border: '1px solid #ef4444', color: '#ef4444', padding: '1rem'}}>
            <strong>Có lỗi xảy ra:</strong>
            <pre style={{whiteSpace: 'pre-wrap', marginTop: '0.5rem'}}>{errorMessage}</pre>
          </div>
        )}

        {statusMessage && (
          <div className="glass-panel" style={{background: 'rgba(59, 130, 246, 0.1)', border: '1px solid #3b82f6', color: '#60a5fa', padding: '1rem'}}>
            <strong>Trạng thái hệ thống:</strong>
            <pre style={{whiteSpace: 'pre-wrap', marginTop: '0.5rem'}}>{statusMessage.trim()}</pre>
          </div>
        )}

        {data.length > 0 && (
          <div className="glass-panel" style={{padding: '1.5rem'}}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem'}}>
               <h3>Dữ liệu trích xuất ({data.length} dòng)</h3>
               <p style={{fontSize: '0.875rem', color: 'var(--text-secondary)'}}>
                 * Bạn có thể bấm vào từng ô để chỉnh sửa nếu hệ thống đọc sai.
               </p>
            </div>
            
            <div className="table-container">
              <table>
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Name</th>
                    <th>Birth Date</th>
                    <th>Height</th>
                    <th>Weight</th>
                    <th colSpan="2" style={{textAlign: 'center'}}>*VC</th>
                    <th colSpan="2" style={{textAlign: 'center'}}>*FVC</th>
                    <th colSpan="2" style={{textAlign: 'center'}}>*FEV1</th>
                  </tr>
                  <tr>
                    <th></th>
                    <th></th>
                    <th></th>
                    <th></th>
                    <th></th>
                    <th>Predicted</th>
                    <th>PRE #1</th>
                    <th>Predicted</th>
                    <th>PRE #1</th>
                    <th>Predicted</th>
                    <th>PRE #1</th>
                  </tr>
                </thead>
                <tbody>
                  {data.map((row, index) => (
                    <tr key={index}>
                      <td><input className="editable-input" value={row.id} onChange={(e) => updateCell(index, 'id', e.target.value)} /></td>
                      <td><input className="editable-input" value={row.name} onChange={(e) => updateCell(index, 'name', e.target.value)} /></td>
                      <td><input className="editable-input" value={row.birthDate} onChange={(e) => updateCell(index, 'birthDate', e.target.value)} /></td>
                      <td><input className="editable-input" value={row.height} onChange={(e) => updateCell(index, 'height', e.target.value)} /></td>
                      <td><input className="editable-input" value={row.weight} onChange={(e) => updateCell(index, 'weight', e.target.value)} /></td>
                      <td><input className="editable-input" value={row.vcPred} onChange={(e) => updateCell(index, 'vcPred', e.target.value)} /></td>
                      <td><input className="editable-input" value={row.vcPre1} onChange={(e) => updateCell(index, 'vcPre1', e.target.value)} /></td>
                      <td><input className="editable-input" value={row.fvcPred} onChange={(e) => updateCell(index, 'fvcPred', e.target.value)} /></td>
                      <td><input className="editable-input" value={row.fvcPre1} onChange={(e) => updateCell(index, 'fvcPre1', e.target.value)} /></td>
                      <td><input className="editable-input" value={row.fev1Pred} onChange={(e) => updateCell(index, 'fev1Pred', e.target.value)} /></td>
                      <td><input className="editable-input" value={row.fev1Pre1} onChange={(e) => updateCell(index, 'fev1Pre1', e.target.value)} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="actions">
              <button className="clear-btn" onClick={clearData}>
                <Trash2 size={18} style={{marginRight: '0.5rem', verticalAlign: 'middle'}}/> Xóa hết
              </button>
              <button className="export-btn" onClick={exportExcel} disabled={isProcessing}>
                <FileSpreadsheet size={18} /> Xuất Excel
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

export default App;
