import { useEffect, useMemo, useState } from 'react';
import { Check, ChevronDown, ChevronUp, Copy, Plus, RotateCcw, Save, Trash2 } from 'lucide-react';
import { themes } from '@/data/themes.js';
import { DEFAULT_CUSTOM_TOKENS } from '@/themes/themeModel';
import { useUiStore } from '@/stores/uiStore';

const fields = [
  ['background', 'Background'], ['backgroundSecondary', 'Secondary background'], ['surface', 'Surface / card'], ['text', 'Text'], ['textSecondary', 'Secondary text'], ['accent', 'Accent'], ['border', 'Border'], ['selection', 'Selection highlight'], ['selectionText', 'Selection text'], ['buttonHover', 'Button hover'], ['success', 'Success'], ['warning', 'Warning'], ['danger', 'Danger'],
];

function BuiltInSwatch({ item, active, onActivate }) {
  return <button type="button" className={`settings-theme-card ${active ? 'active' : ''}`} onClick={onActivate}>
    <div style={{ background: item.bg }}><i style={{ background: item.box || item.card }} /><i style={{ background: item.gui || item.accent }} /><i style={{ background: item.selection || item.accent }} /><i style={{ background: item.text }} /></div>
    <span><strong>{item.name}</strong><small>Built-in · protected preset</small></span>{active && <Check size={16} />}
  </button>;
}

function CustomThemeCard({ item, active, index, count, onActivate, onEdit, onDuplicate, onDelete, onMove }) {
  const t = item.tokens;
  return <article className={`saved-theme-card ${active ? 'active' : ''}`}>
    <button type="button" className="saved-theme-main" onClick={onActivate}>
      <span className="saved-theme-colors" style={{ '--c1': t.background, '--c2': t.surface, '--c3': t.accent, '--c4': t.text }}><i /><i /><i /><i /></span>
      <span><strong>{item.name}</strong><small>{active ? 'Active custom preset' : 'Saved custom preset'}</small></span>{active && <Check size={16} />}
    </button>
    <div className="saved-theme-actions">
      <button type="button" onClick={onEdit}>Edit</button><button type="button" onClick={onDuplicate} title="Duplicate"><Copy size={14} /></button>
      <button type="button" disabled={index === 0} onClick={() => onMove(-1)} title="Move up"><ChevronUp size={14} /></button><button type="button" disabled={index === count - 1} onClick={() => onMove(1)} title="Move down"><ChevronDown size={14} /></button>
      <button type="button" className="danger" onClick={onDelete} title="Delete"><Trash2 size={14} /></button>
    </div>
  </article>;
}

export default function ThemeManager() {
  const theme = useUiStore((state) => state.theme);
  const activateTheme = useUiStore((state) => state.activateTheme);
  const createTheme = useUiStore((state) => state.createTheme);
  const updateTheme = useUiStore((state) => state.updateTheme);
  const renameTheme = useUiStore((state) => state.renameTheme);
  const duplicateTheme = useUiStore((state) => state.duplicateTheme);
  const deleteTheme = useUiStore((state) => state.deleteTheme);
  const resetCustomTheme = useUiStore((state) => state.resetCustomTheme);
  const moveCustomTheme = useUiStore((state) => state.moveCustomTheme);
  const restoreBuiltInThemes = useUiStore((state) => state.restoreBuiltInThemes);
  const [editingId, setEditingId] = useState(null);
  const [name, setName] = useState('');
  const [draft, setDraft] = useState({ ...DEFAULT_CUSTOM_TOKENS });
  const [message, setMessage] = useState('');

  const editing = useMemo(() => theme.customThemes.find((item) => item.id === editingId) || null, [theme.customThemes, editingId]);
  useEffect(() => { if (!editing) return; setName(editing.name); setDraft({ ...editing.tokens }); }, [editing]);

  const startNew = () => { setEditingId(null); setName(`My Theme ${theme.customThemes.length + 1}`); setDraft({ ...DEFAULT_CUSTOM_TOKENS }); setMessage(''); };
  const startEdit = (item) => { setEditingId(item.id); setName(item.name); setDraft({ ...item.tokens }); setMessage(''); };
  const save = () => {
    if (!name.trim()) { setMessage('Give the theme a name before saving.'); return; }
    if (editingId) { renameTheme(editingId, name); updateTheme(editingId, draft); activateTheme(editingId); setMessage('Theme updated and activated.'); }
    else { const id = createTheme(name, draft); setEditingId(id); setMessage('Theme saved as a reusable preset.'); }
  };
  const reset = () => { if (editingId) { resetCustomTheme(editingId); const next = useUiStore.getState().theme.customThemes.find((item) => item.id === editingId); if (next) setDraft({ ...next.tokens }); setMessage('This custom theme was reset to the WALLET foundation.'); } else { setDraft({ ...DEFAULT_CUSTOM_TOKENS }); setMessage('New-theme draft reset.'); } };

  return <div className="theme-manager">
    <div className="settings-theme-presets"><div className="theme-library-head"><div><h3>Built-in themes</h3><small>Protected presets cannot be edited or deleted.</small></div><button type="button" onClick={restoreBuiltInThemes}><RotateCcw size={15} />Restore Obsidian Gold</button></div><div>{themes.map((item) => <BuiltInSwatch key={item.id} item={item} active={theme.activeThemeId === item.id} onActivate={() => activateTheme(item.id)} />)}</div></div>

    <section className="saved-theme-library"><header><div><h3>Saved custom themes</h3><small>Reusable local UI preferences. No credentials or financial data are stored here.</small></div><button type="button" onClick={startNew}><Plus size={15} />Create theme</button></header>
      {theme.customThemes.length === 0 ? <div className="saved-theme-empty">No saved custom themes yet. Create one and it will behave like a normal preset after restart.</div> : <div className="saved-theme-list">{theme.customThemes.map((item, index) => <CustomThemeCard key={item.id} item={item} active={theme.activeThemeId === item.id} index={index} count={theme.customThemes.length} onActivate={() => activateTheme(item.id)} onEdit={() => startEdit(item)} onDuplicate={() => { const id = duplicateTheme(item.id); if (id) setEditingId(id); }} onDelete={() => { if (deleteTheme(item.id) && editingId === item.id) startNew(); }} onMove={(direction) => moveCustomTheme(item.id, direction)} />)}</div>}
    </section>

    <article className="settings-custom-theme"><header><div><strong>{editingId ? `Edit ${editing?.name || 'custom theme'}` : 'Custom Theme Creator'}</strong><small>Typed UI tokens only. Wallet AI can use controlled theme actions later; it never edits CSS source.</small></div><div className="theme-editor-head-actions"><button type="button" onClick={reset}><RotateCcw size={15} />Reset</button><button type="button" className="settings-primary compact" onClick={save}><Save size={15} />{editingId ? 'Save changes' : 'Save theme'}</button></div></header>
      <label className="theme-name-field"><span>Theme name</span><input value={name} maxLength={48} onChange={(event) => setName(event.target.value)} placeholder="e.g. Matrix Green" /></label>
      <div className="settings-custom-layout"><div className="settings-custom-fields expanded-theme-fields">{fields.map(([key, label]) => <label key={key}><span>{label}</span><div><input type="color" value={draft[key]} onChange={(event) => setDraft({ ...draft, [key]: event.target.value.toUpperCase() })} /><input value={draft[key]} maxLength="7" onChange={(event) => /^#[0-9a-fA-F]{0,6}$/.test(event.target.value) && setDraft({ ...draft, [key]: event.target.value.toUpperCase() })} /></div></label>)}</div>
        <div className="settings-live-preview" style={{ '--preview-accent': draft.accent, '--preview-bg': draft.background, '--preview-card': draft.surface, '--preview-text': draft.text, '--preview-border': draft.border, '--preview-glow': draft.accent, '--preview-selection': draft.selection, '--preview-selection-text': draft.selectionText }}><header><img src="./assets/wallet-icon.png" alt="" /><strong>WALLET · PREVIEW</strong></header><article><small>THEME PREVIEW · NOT A BALANCE</small><strong>₹12,345.67 PREVIEW</strong><div><button>Send</button><button>Activity</button></div></article><p className="theme-selection-sample">Drag across this text to preview the selection highlight.</p><footer><span /><span /><span /></footer></div>
      </div>{message && <p className="theme-save-message" role="status">{message}</p>}
    </article>
  </div>;
}
