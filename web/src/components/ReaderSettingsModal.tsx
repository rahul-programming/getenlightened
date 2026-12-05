import { RefreshCw, Trash2, X } from "lucide-react";
import type { FontFamily, ReaderSettings, ReaderTheme, VersionManifest } from "../types";

interface Props {
  open: boolean;
  settings: ReaderSettings;
  version: VersionManifest | null;
  cachedCount: number;
  onUpdateSettings: (next: ReaderSettings) => void;
  onCheckUpdates: () => void;
  onClearCache: () => void;
  onClose: () => void;
}

export function ReaderSettingsModal({
  open,
  settings,
  version,
  cachedCount,
  onUpdateSettings,
  onCheckUpdates,
  onClearCache,
  onClose,
}: Props) {
  if (!open) return null;

  const themes: { id: ReaderTheme; label: string }[] = [
    { id: "paper", label: "Warm Paper" },
    { id: "light", label: "Crisp Light" },
    { id: "dark", label: "Dark Slate" },
  ];

  const fonts: { id: FontFamily; label: string }[] = [
    { id: "serif", label: "Book Serif" },
    { id: "sans", label: "Clean Sans" },
  ];

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
          <h3 style={{ margin: 0 }}>Reader &amp; Cache Settings</h3>
          <button className="icon-btn" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div style={{ marginBottom: 14 }}>
          <div style={{ fontSize: "0.82rem", fontWeight: 600, marginBottom: 6 }}>Theme</div>
          <div className="pill-tabs" style={{ marginBottom: 0 }}>
            {themes.map((t) => (
              <button
                key={t.id}
                className={`icon-btn ${settings.theme === t.id ? "active" : ""}`}
                onClick={() => onUpdateSettings({ ...settings, theme: t.id })}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div style={{ marginBottom: 14 }}>
          <div style={{ fontSize: "0.82rem", fontWeight: 600, marginBottom: 6 }}>Typeface</div>
          <div className="pill-tabs" style={{ marginBottom: 0 }}>
            {fonts.map((f) => (
              <button
                key={f.id}
                className={`icon-btn ${settings.fontFamily === f.id ? "active" : ""}`}
                onClick={() => onUpdateSettings({ ...settings, fontFamily: f.id })}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid-2" style={{ marginBottom: 16 }}>
          <div>
            <div style={{ fontSize: "0.82rem", fontWeight: 600, marginBottom: 4 }}>
              Font Size ({settings.fontSize}px)
            </div>
            <input
              type="range"
              min={15}
              max={23}
              value={settings.fontSize}
              onChange={(e) => onUpdateSettings({ ...settings, fontSize: Number(e.target.value) })}
              style={{ width: "100%" }}
            />
          </div>
          <div>
            <div style={{ fontSize: "0.82rem", fontWeight: 600, marginBottom: 4 }}>
              Line Height ({settings.lineHeight})
            </div>
            <input
              type="range"
              min={1.45}
              max={2.0}
              step={0.05}
              value={settings.lineHeight}
              onChange={(e) => onUpdateSettings({ ...settings, lineHeight: Number(e.target.value) })}
              style={{ width: "100%" }}
            />
          </div>
        </div>

        <div className="card-alt">
          <div style={{ fontWeight: 700, fontSize: "0.86rem", marginBottom: 4 }}>
            Local Cache &amp; GitHub Auto-Sync
          </div>
          <div className="mono" style={{ fontSize: "0.76rem", color: "var(--muted)", marginBottom: 10 }}>
            Build: {version?.buildVersion || "local"} · Cached books: {cachedCount}
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button className="icon-btn active" onClick={onCheckUpdates}>
              <RefreshCw size={14} /> Check GitHub Updates
            </button>
            <button className="icon-btn" onClick={onClearCache}>
              <Trash2 size={14} /> Clear Local Cache
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
