import FileUpload from './kokonutui/file-upload';

export default function UploadPanel({ file, onFile }) {
  return (
    <div className="card">
      <h2><span className="step">1</span> Upload your PDF</h2>
      <FileUpload
        acceptedFileTypes={['.pdf', 'application/pdf']}
        className="watermark-file-upload"
        maxFileSize={0}
        maxFiles={20}
        multiple
        onUpload={(selectedFile) => onFile(selectedFile)}
        uploadDelay={0}
      />
      {file && (
        <div className="file-info">
          <span className="file-name" title={file.name}>{file.name}</span>
          <span className="file-meta">{file.meta}</span>
        </div>
      )}
    </div>
  );
}
