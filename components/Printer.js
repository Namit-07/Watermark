export default function Printer({ status, phase }) {
  return <div className="printer" aria-live="polite">
    <div className="printer-head"><span className="printer-logo" aria-hidden="true">✦</span><span className="printer-home">⌂&nbsp; Home</span></div>
    <div className="printer-screen"><div><strong>Watermark Studio</strong><span className="printer-total">PDF</span></div><span>{status}</span></div>
    <div className="printer-slot"><div className={`printer-paper ${phase === 'printing' ? 'is-printing' : ''} ${phase === 'complete' ? 'is-complete' : ''}`}>PDF</div></div>
  </div>;
}
