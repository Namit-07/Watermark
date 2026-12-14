'use client';

import JSZip from 'jszip';
import { useEffect, useRef, useState } from 'react';
import Hero from './Hero';
import UploadPanel from './UploadPanel';
import SettingsPanel from './SettingsPanel';
import PreviewPanel from './PreviewPanel';

const defaultSettings = {
  type: 'text',
  text: 'CONFIDENTIAL',
  font: 'Helvetica',
  color: '#dc2626',
  fontSize: 48,
  angle: 45,
  opacity: 25,
  placement: 'tile',
  layer: 'front',
  gapX: 60,
  gapY: 60,
  imageScale: 15,
};

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function WatermarkStudio() {
  const originalCanvasRef = useRef(null);
  const watermarkedCanvasRef = useRef(null);
  const sourceRef = useRef(null);
  const sourceNameRef = useRef('');
  const imageRef = useRef(null);
  const generationRef = useRef(0);
  const debounceRef = useRef(null);
  const printFrameRef = useRef(null);
  const printUrlRef = useRef(null);
  const [settings, setSettings] = useState(defaultSettings);
  const [file, setFile] = useState(null);
  const [image, setImage] = useState(null);
  const [resultBytes, setResultBytes] = useState(null);
  const [status, setStatus] = useState('Waiting for a PDF…');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [printRequest, setPrintRequest] = useState(0);
  const [showWorkspace, setShowWorkspace] = useState(false);
  const [batchResults, setBatchResults] = useState([]);
  const [batchSources, setBatchSources] = useState([]);
  const [batchBusy, setBatchBusy] = useState(false);

  useEffect(() => {
    if (window.pdfjsLib?.GlobalWorkerOptions) {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = '/vendor/pdf.worker.min.js';
    }
    return () => clearTimeout(debounceRef.current);
  }, []);

  async function renderPage(bytes, canvas, pageCount) {
    if (!window.pdfjsLib) throw new Error('The PDF renderer failed to load.');
    const doc = await window.pdfjsLib.getDocument({ data: bytes.slice() }).promise;
    try {
      const page = await doc.getPage(1);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: 300 / base.width });
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
      return pageCount;
    } finally {
      await doc.destroy();
    }
  }

  async function ingest(name, bytes) {
    setResultBytes(null);
    setError('');
    if (!bytes || !String.fromCharCode(...bytes.slice(0, 1024)).includes('%PDF-')) {
      setError('That file does not look like a valid PDF. Please choose a .pdf file.');
      return;
    }
    sourceRef.current = bytes;
    sourceNameRef.current = name;
    generationRef.current += 1;
    setBusy(true);
    setStatus('Reading PDF…');
    try {
      const doc = await window.pdfjsLib.getDocument({ data: bytes.slice() }).promise;
      const pages = doc.numPages;
      await renderPage(bytes, originalCanvasRef.current, pages);
      await doc.destroy();
      setFile({ name, meta: `${formatBytes(bytes.length)} · ${pages} page${pages === 1 ? '' : 's'}`, pages });
      scheduleGenerate();
    } catch (caught) {
      setError(`Could not read PDF: ${caught?.message || caught}`);
      setStatus('Could not read PDF');
      sourceRef.current = null;
    } finally {
      setBusy(false);
    }
  }

  function scheduleGenerate() {
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(generate, 220);
  }

  async function generate() {
    if (!sourceRef.current || !window.WatermarkEngine) return;
    const sequence = ++generationRef.current;
    setBusy(true);
    setError('');
    try {
      const nextSettings = { ...settings, opacity: settings.opacity / 100, imageBytes: imageRef.current?.bytes, imageType: imageRef.current?.type };
      const result = await window.WatermarkEngine.applyWatermark(sourceRef.current, nextSettings);
      if (sequence !== generationRef.current) return;
      setResultBytes(result.bytes);
      setStatus(`✓ ${result.pageCount} page${result.pageCount === 1 ? '' : 's'} watermarked`);
      setFile((current) => current ? { ...current, pages: result.pageCount } : current);
      await renderPage(result.bytes, watermarkedCanvasRef.current, result.pageCount);
    } catch (caught) {
      if (sequence !== generationRef.current) return;
      setError(caught?.message || String(caught));
      setStatus('Could not watermark');
    } finally {
      if (sequence === generationRef.current) setBusy(false);
    }
  }

  useEffect(() => {
    if (sourceRef.current) scheduleGenerate();
  }, [settings, image]);

  useEffect(() => {
    let cancelled = false;
    if (!batchSources.length) {
      setBatchResults([]);
      setBatchBusy(false);
      return () => { cancelled = true; };
    }

    setBatchBusy(true);
    const watermarkSettings = {
      ...settings,
      opacity: settings.opacity / 100,
      imageBytes: imageRef.current?.bytes,
      imageType: imageRef.current?.type,
    };
    Promise.all(batchSources.map(async (source) => {
      const result = await window.WatermarkEngine.applyWatermark(source.sourceBytes, watermarkSettings);
      return { ...source, bytes: result.bytes, pages: result.pageCount, size: formatBytes(result.bytes.length) };
    })).then((results) => {
      if (!cancelled) setBatchResults(results);
    }).catch((caught) => {
      if (!cancelled) setError(caught?.message || String(caught));
    }).finally(() => {
      if (!cancelled) setBatchBusy(false);
    });

    return () => { cancelled = true; };
  }, [batchSources, settings, image]);

  async function handleFile(selected) {
    if (!selected) return;
    if (!/\.pdf$/i.test(selected.name) && selected.type !== 'application/pdf') {
      setError('Please choose a .pdf file.');
      return;
    }
    const bytes = new Uint8Array(await selected.arrayBuffer());
    if (!String.fromCharCode(...bytes.slice(0, 1024)).includes('%PDF-')) {
      throw new Error('That file does not look like a valid PDF.');
    }
    const sourceDoc = await window.pdfjsLib.getDocument({ data: bytes.slice() }).promise;
    const pages = sourceDoc.numPages;
    await sourceDoc.destroy();
    const watermarkSettings = {
      ...settings,
      opacity: settings.opacity / 100,
      imageBytes: imageRef.current?.bytes,
      imageType: imageRef.current?.type,
    };
    const result = await window.WatermarkEngine.applyWatermark(bytes, watermarkSettings);
    const batchResult = {
      id: `${selected.name}-${Date.now()}-${Math.random()}`,
      name: selected.name,
      bytes: result.bytes,
      sourceBytes: bytes,
      pages: result.pageCount,
      size: formatBytes(result.bytes.length),
    };
    setBatchSources((current) => [...current, batchResult]);
    setBatchResults((current) => [...current, batchResult]);
    if (!sourceRef.current) {
      sourceRef.current = bytes;
      sourceNameRef.current = selected.name;
      setFile({ name: selected.name, meta: `${formatBytes(bytes.length)} · ${pages} page${pages === 1 ? '' : 's'}`, pages });
      setResultBytes(result.bytes);
      setStatus(`✓ ${result.pageCount} page${result.pageCount === 1 ? '' : 's'} watermarked`);
      await renderPage(bytes, originalCanvasRef.current, pages);
      await renderPage(result.bytes, watermarkedCanvasRef.current, result.pageCount);
    }
  }

  async function createSample() {
    setBusy(true);
    try {
      await ingest('sample-acme-report.pdf', new Uint8Array(await window.WatermarkEngine.createSamplePdf()));
    } catch (caught) {
      setError(`Could not create the sample: ${caught?.message || caught}`);
    } finally {
      setBusy(false);
    }
  }

  async function handleImage(selected) {
    if (!selected) return;
    const bytes = new Uint8Array(await selected.arrayBuffer());
    const type = window.WatermarkEngine.detectImageType(bytes);
    if (type === 'unknown') {
      setError('Unsupported image type. Use PNG or JPEG.');
      return;
    }
    imageRef.current = { bytes, type };
    setImage({ name: selected.name });
  }

  function print() {
    if (!resultBytes) return;
    const url = URL.createObjectURL(new Blob([resultBytes], { type: 'application/pdf' }));
    const frame = document.createElement('iframe');
    frame.className = 'print-frame';
    frame.src = url;
    frame.onload = () => { frame.dataset.ready = 'true'; };
    document.body.appendChild(frame);
    printFrameRef.current = frame;
    printUrlRef.current = url;
  }

  function finishPrint() {
    const frame = printFrameRef.current;
    if (!frame) return;
    const openDialog = () => setTimeout(() => {
      frame.contentWindow?.focus();
      frame.contentWindow?.print();
      setTimeout(() => {
        frame.remove();
        if (printUrlRef.current) URL.revokeObjectURL(printUrlRef.current);
        printFrameRef.current = null;
        printUrlRef.current = null;
      }, 1000);
    }, 700);
    if (frame.dataset.ready === 'true' || frame.contentDocument?.readyState === 'complete') openDialog();
    else frame.addEventListener('load', openDialog, { once: true });
  }

  function downloadResult(result) {
    const url = URL.createObjectURL(new Blob([result.bytes], { type: 'application/pdf' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${result.name.replace(/\.pdf$/i, '') || 'document'}-watermarked.pdf`;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  async function downloadBatchZip() {
    if (batchBusy || batchResults.length < 2) return;
    const zip = new JSZip();
    const usedNames = new Map();
    for (const result of batchResults) {
      const baseName = `${result.name.replace(/\.pdf$/i, '') || 'document'}-watermarked.pdf`;
      const duplicateCount = usedNames.get(baseName) || 0;
      usedNames.set(baseName, duplicateCount + 1);
      const fileName = duplicateCount ? `${baseName.replace(/\.pdf$/i, '')}-${duplicateCount + 1}.pdf` : baseName;
      zip.file(fileName, result.bytes);
    }
    const blob = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'watermarked-pdfs.zip';
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  return <>
    {!showWorkspace && <Hero onStart={() => setShowWorkspace(true)} />}
    {showWorkspace && <>
      <header className="site-header"><div className="brand"><span className="brand-icon" aria-hidden="true">🖋️</span><div className="brand-text"><h1>Watermark <em>Studio</em></h1><p>Stamp every page of your PDF — privately, right in your browser.</p></div></div></header>
      <main id="app" className="layout">
        <section className="column"><UploadPanel file={file} onFile={handleFile} /><SettingsPanel settings={settings} image={image} onChange={setSettings} onImage={handleImage} onClearImage={() => { imageRef.current = null; setImage(null); }} /></section>
        <section className="column"><PreviewPanel originalCanvasRef={originalCanvasRef} watermarkedCanvasRef={watermarkedCanvasRef} file={file} status={status} error={error} resultSize={resultBytes ? formatBytes(resultBytes.length) : ''} canUseResult={Boolean(resultBytes) && !busy} batchCount={batchSources.length} batchBusy={batchBusy} batchResults={batchResults} onDownloadBatch={downloadBatchZip} onDownloadResult={downloadResult} printRequest={printRequest} onRequestPrint={() => setPrintRequest((value) => value + 1)} onPrintFinished={print} onPrinted={finishPrint} /></section>
      </main>
    </>}
    {busy && <div className="busy" aria-live="polite"><div className="spinner" /></div>}
  </>;
}
