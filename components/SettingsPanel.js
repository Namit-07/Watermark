export default function SettingsPanel({ settings, image, onChange, onImage, onClearImage }) {
  const update = (key, value) => onChange({ ...settings, [key]: value });
  const range = (key, label, min, max, step = 1, suffix = '') => (
    <div className="field">
      <label htmlFor={`wm-${key}`}>{label} — <span className="val">{settings[key]}{suffix}</span></label>
      <input id={`wm-${key}`} type="range" min={min} max={max} step={step} value={settings[key]} onChange={(e) => update(key, Number(e.target.value))} />
    </div>
  );

  return (
    <div className="card">
      <h2><span className="step">2</span> Configure watermark</h2>
      <fieldset className="field"><legend>Watermark type</legend><div className="segmented">
        {['text', 'image'].map((type) => <label className="seg" key={type}><input type="radio" name="wmType" checked={settings.type === type} onChange={() => update('type', type)} /><span>{type === 'text' ? 'Text' : 'Logo image'}</span></label>)}
      </div></fieldset>
      {settings.type === 'text' ? <div>
        <div className="field"><label htmlFor="wmText">Text</label><input id="wmText" type="text" value={settings.text} maxLength="60" onChange={(e) => update('text', e.target.value)} /></div>
        <div className="row-2"><div className="field"><label htmlFor="wmFont">Font</label><select id="wmFont" value={settings.font} onChange={(e) => update('font', e.target.value)}>{['Helvetica', 'Helvetica Bold', 'Times Roman', 'Times Roman Bold', 'Courier', 'Courier Bold'].map((font) => <option key={font}>{font}</option>)}</select></div><div className="field"><label htmlFor="wmColor">Color</label><div className="color-wrap"><input id="wmColor" type="color" value={settings.color} onChange={(e) => update('color', e.target.value)} /><span className="val mono">{settings.color}</span></div></div></div>
        {range('fontSize', 'Font size', 8, 144, 1, ' pt')}
      </div> : <div>
        <div className="field"><label>Logo image (PNG / JPEG)</label><div className="mini-drop" onClick={() => document.getElementById('imageInput').click()}><p>{image ? image.name : 'Click to choose an image…'}</p>{image && <button type="button" className="link-btn" onClick={(e) => { e.stopPropagation(); onClearImage(); }}>Remove image</button>}</div></div>
        <input id="imageInput" type="file" accept="image/png,image/jpeg" hidden onChange={(e) => onImage(e.target.files?.[0])} />
        {range('imageScale', 'Size', 5, 80, 1, '% of page height')}
      </div>}
      <div className="row-2">{range('angle', 'Angle', -90, 90, 1, '°')}{range('opacity', 'Opacity', 5, 100, 5, '%')}</div>
      <fieldset className="field"><legend>Placement</legend><div className="segmented">{['tile', 'center'].map((value) => <label className="seg" key={value}><input type="radio" name="wmPlacement" checked={settings.placement === value} onChange={() => update('placement', value)} /><span>{value === 'tile' ? 'Tiled' : 'Centered'}</span></label>)}</div></fieldset>
      {settings.placement === 'tile' && <div className="row-2">{range('gapX', 'Horizontal gap', 0, 200, 5, ' pt')}{range('gapY', 'Vertical gap', 0, 200, 5, ' pt')}</div>}
      <fieldset className="field"><legend>Layer</legend><div className="segmented">{['front', 'behind'].map((value) => <label className="seg" key={value}><input type="radio" name="wmLayer" checked={settings.layer === value} onChange={() => update('layer', value)} /><span>{value === 'front' ? 'In front' : 'Behind'}</span></label>)}</div></fieldset>
    </div>
  );
}
