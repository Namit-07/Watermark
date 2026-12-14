import ReceiptPrinter from './kokonutui/receipt-printer';

export default function PreviewPanel({
  originalCanvasRef,
  watermarkedCanvasRef,
  file,
  status,
  error,
  resultSize,
  canUseResult,
  batchCount,
  batchBusy,
  batchResults,
  onDownloadBatch,
  onDownloadResult,
  printRequest,
  onRequestPrint,
  onPrintFinished,
  onPrinted,
}) {
  const isBatch = batchCount > 1;

  return <div className="card result-card">
    <div className="card-head"><h2><span className="step">3</span> Preview &amp; download</h2><span className={`badge ${error ? 'badge-warn' : ''}`}>{status}</span></div>
    {error && <div className="error" role="alert">{error}</div>}
    <div className="previews">
      <figure className="preview-frame"><figcaption>Original · <span>page 1{file ? ` of ${file.pages}` : ''}</span></figcaption><div className="canvas-wrap"><canvas ref={originalCanvasRef} /></div></figure>
      <figure className="preview-frame"><figcaption>Watermarked · <span>page 1{file ? ` of ${file.pages}` : ''}</span></figcaption><div className="canvas-wrap"><canvas ref={watermarkedCanvasRef} /></div></figure>
    </div>
    {!isBatch && <div className="actions">
      <button type="button" className="btn primary" disabled={!canUseResult} onClick={onRequestPrint}>Print receipt</button>
      <span className="muted">{resultSize}</span>
    </div>}
    {isBatch && <div className="batch-results batch-only">
      <button type="button" className="btn primary" disabled={batchBusy || batchResults.length !== batchCount} onClick={onDownloadBatch}>
        {batchBusy ? 'Updating PDFs…' : 'Download all as ZIP'}
      </button>
      {batchResults.map((result) => <div className="batch-result" key={result.id}>
        <span className="file-name" title={result.name}>{result.name}</span>
        <span className="file-meta">{result.pages} page{result.pages === 1 ? '' : 's'} · {result.size}</span>
        <button type="button" className="link-btn" disabled={batchBusy} onClick={() => onDownloadResult(result)}>Download</button>
      </div>)}
    </div>}
    {!isBatch && <div className="kokonut-printer-wrap">
      <ReceiptPrinter
        autoPrint={false}
        className="receipt-printer"
        date="Watermarked PDF"
        items={[{ name: 'Document', quantity: 1, price: 0 }]}
        merchant="Watermark Studio"
        onPrint={onPrintFinished}
        printRequest={printRequest}
        showPrintButton={false}
        onPrinted={onPrinted}
        order="READY TO SAVE"
        tax={0}
      />
    </div>}
    {!isBatch && <p className="hint">Preview auto-updates as you change the settings above.</p>}
  </div>;
}
