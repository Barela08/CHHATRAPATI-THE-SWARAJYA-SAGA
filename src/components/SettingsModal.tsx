import { useState } from 'react';
import type { ControlBindings } from '../game/controls';
import type { LocalizedStrings } from '../i18n/strings';
import { getDefaultSettings, getPresetOverrides } from '../game/settings';
import type {
  AtmosphereMode,
  GameSettings,
  GraphicsQuality,
  LanguageCode,
  ThemeMode,
  TouchMode,
} from '../types/game';
import { ControlsPanel } from './ControlsPanel';

interface SettingsModalProps {
  settings: GameSettings;
  bindings: ControlBindings;
  initialTab?: 'general' | 'controls';
  t: LocalizedStrings;
  onChange: (next: GameSettings) => void;
  onChangeBindings: (next: ControlBindings) => void;
  onRemappingChange?: (active: boolean) => void;
  onClose: () => void;
}

export function SettingsModal({
  settings,
  bindings,
  initialTab = 'general',
  t,
  onChange,
  onChangeBindings,
  onRemappingChange,
  onClose,
}: SettingsModalProps) {
  const sm = t.settingsModal;
  const [tab, setTab] = useState<'general' | 'controls'>(initialTab);

  const setQuality = (quality: GraphicsQuality) => {
    const preset = getPresetOverrides(quality);
    onChange({ ...settings, quality, ...preset });
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-[#39E879]/35 bg-[#0A0A0A] text-[#f4f7f5] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 bg-[#101211] px-5 py-3.5">
          <h2 id="settings-modal-title" className="font-display text-lg font-bold tracking-wider text-[#39E879]">
            {tab === 'controls' ? 'Keyboard & Mouse Controls' : sm.title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className="rounded px-2.5 py-1 text-sm font-semibold text-[#98a8a0] hover:bg-white/10 hover:text-white"
          >
            ✕
          </button>
        </div>

        {/* Tab Bar */}
        <div
          className="flex items-center gap-1 border-b border-white/10 bg-[#0d0e0e] px-5 py-2"
          role="tablist"
          aria-label="Settings tabs"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'general'}
            onClick={() => setTab('general')}
            className={`rounded px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              tab === 'general'
                ? 'bg-[#39E879] text-[#0A0A0A]'
                : 'text-[#b5c2bc] hover:bg-white/10 hover:text-white'
            }`}
          >
            Graphics, Weather & Audio
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'controls'}
            onClick={() => setTab('controls')}
            className={`rounded px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              tab === 'controls'
                ? 'bg-[#39E879] text-[#0A0A0A]'
                : 'text-[#b5c2bc] hover:bg-white/10 hover:text-white'
            }`}
          >
            Controls (Remappable)
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {tab === 'controls' ? (
            <ControlsPanel
              bindings={bindings}
              onChangeBindings={onChangeBindings}
              onRemappingChange={onRemappingChange}
            />
          ) : (
            <div className="space-y-5 text-sm">
              {/* Graphics & Atmosphere */}
              <section className="space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#39E879]">
                  {sm.graphics} & Atmosphere
                </h3>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">Weather & Lighting</span>
                  <div className="flex items-center gap-1 rounded border border-white/15 bg-[#121413] p-1">
                    {([
                      { id: 'clear', label: 'Golden Hour' },
                      { id: 'monsoon_rain', label: 'Monsoon Rain' },
                      { id: 'night_watch', label: 'Night Watch' },
                    ] as Array<{ id: AtmosphereMode; label: string }>).map((atm) => (
                      <button
                        key={atm.id}
                        type="button"
                        onClick={() => onChange({ ...settings, atmosphere: atm.id })}
                        className={`rounded px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                          settings.atmosphere === atm.id
                            ? 'bg-[#00C8D7] text-[#0A0A0A]'
                            : 'text-[#b5c2bc] hover:text-white'
                        }`}
                      >
                        {atm.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">{sm.quality}</span>
                  <div className="flex items-center gap-1 rounded border border-white/15 bg-[#121413] p-1">
                    {(['low', 'medium', 'high'] as GraphicsQuality[]).map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => setQuality(q)}
                        className={`rounded px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                          settings.quality === q
                            ? 'bg-[#39E879] text-[#0A0A0A]'
                            : 'text-[#b5c2bc] hover:text-white'
                        }`}
                      >
                        {q === 'low' ? 'Low' : q === 'medium' ? 'Medium' : 'High'}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="flex items-center justify-between gap-4">
                  <span className="font-medium">
                    {sm.renderScale}{' '}
                    <span className="font-mono-num text-xs opacity-75">
                      ({Math.round(settings.renderScale * 100)}%)
                    </span>
                  </span>
                  <input
                    type="range"
                    min={0.65}
                    max={1.0}
                    step={0.05}
                    value={settings.renderScale}
                    onChange={(e) =>
                      onChange({ ...settings, renderScale: parseFloat(e.target.value) })
                    }
                    className="w-40 accent-[#39E879]"
                  />
                </label>

                <div className="flex items-center justify-between">
                  <label htmlFor="opt-shadows" className="font-medium">
                    {sm.shadows}
                  </label>
                  <input
                    id="opt-shadows"
                    type="checkbox"
                    checked={settings.shadows}
                    onChange={(e) => onChange({ ...settings, shadows: e.target.checked })}
                    className="h-4 w-4 accent-[#39E879]"
                  />
                </div>

                <div className="flex items-center justify-between">
                  <label htmlFor="opt-fog" className="font-medium">
                    {sm.fog}
                  </label>
                  <input
                    id="opt-fog"
                    type="checkbox"
                    checked={settings.fogEnabled}
                    onChange={(e) => onChange({ ...settings, fogEnabled: e.target.checked })}
                    className="h-4 w-4 accent-[#39E879]"
                  />
                </div>
              </section>

              <hr className="border-white/10" />

              {/* Audio */}
              <section className="space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#39E879]">
                  {sm.audio}
                </h3>
                <label className="flex items-center justify-between gap-4">
                  <span className="font-medium">
                    {sm.masterVolume}{' '}
                    <span className="font-mono-num text-xs opacity-75">
                      ({Math.round(settings.masterVolume * 100)}%)
                    </span>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={settings.masterVolume}
                    onChange={(e) =>
                      onChange({ ...settings, masterVolume: parseFloat(e.target.value) })
                    }
                    className="w-40 accent-[#39E879]"
                  />
                </label>
                <label className="flex items-center justify-between gap-4">
                  <span className="font-medium">
                    {sm.sfxVolume}{' '}
                    <span className="font-mono-num text-xs opacity-75">
                      ({Math.round(settings.sfxVolume * 100)}%)
                    </span>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={settings.sfxVolume}
                    onChange={(e) =>
                      onChange({ ...settings, sfxVolume: parseFloat(e.target.value) })
                    }
                    className="w-40 accent-[#39E879]"
                  />
                </label>
                <label className="flex items-center justify-between gap-4">
                  <span className="font-medium">
                    {sm.ambienceVolume}{' '}
                    <span className="font-mono-num text-xs opacity-75">
                      ({Math.round(settings.ambienceVolume * 100)}%)
                    </span>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={settings.ambienceVolume}
                    onChange={(e) =>
                      onChange({ ...settings, ambienceVolume: parseFloat(e.target.value) })
                    }
                    className="w-40 accent-[#39E879]"
                  />
                </label>
              </section>

              <hr className="border-white/10" />

              {/* Sensitivity, Touch, Language & Theme */}
              <section className="space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#39E879]">
                  {sm.controls} & {sm.interface}
                </h3>

                <label className="flex items-center justify-between gap-4">
                  <span className="font-medium">
                    {sm.mouseSensitivity}{' '}
                    <span className="font-mono-num text-xs opacity-75">
                      ({settings.mouseSensitivity.toFixed(1)}x)
                    </span>
                  </span>
                  <input
                    type="range"
                    min={0.4}
                    max={2.0}
                    step={0.1}
                    value={settings.mouseSensitivity}
                    onChange={(e) =>
                      onChange({ ...settings, mouseSensitivity: parseFloat(e.target.value) })
                    }
                    className="w-40 accent-[#39E879]"
                  />
                </label>

                <div className="flex items-center justify-between">
                  <label htmlFor="opt-invert-y" className="font-medium">
                    {sm.invertY}
                  </label>
                  <input
                    id="opt-invert-y"
                    type="checkbox"
                    checked={settings.invertY}
                    onChange={(e) => onChange({ ...settings, invertY: e.target.checked })}
                    className="h-4 w-4 accent-[#39E879]"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">{sm.touchControls}</span>
                  <div className="flex items-center gap-1 rounded border border-white/15 bg-[#121413] p-1">
                    {(['auto', 'always', 'off'] as TouchMode[]).map((tm) => (
                      <button
                        key={tm}
                        type="button"
                        onClick={() => onChange({ ...settings, touchControls: tm })}
                        className={`rounded px-2.5 py-1 text-xs font-semibold ${
                          settings.touchControls === tm
                            ? 'bg-[#39E879] text-[#0A0A0A]'
                            : 'text-[#b5c2bc] hover:text-white'
                        }`}
                      >
                        {tm === 'auto' ? sm.touchAuto : tm === 'always' ? sm.touchAlways : sm.touchOff}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">{sm.language}</span>
                  <div className="flex items-center gap-1 rounded border border-white/15 bg-[#121413] p-1">
                    {(['en', 'mr', 'hi'] as LanguageCode[]).map((code) => (
                      <button
                        key={code}
                        type="button"
                        onClick={() => onChange({ ...settings, language: code })}
                        className={`rounded px-2.5 py-1 text-xs font-semibold ${
                          settings.language === code
                            ? 'bg-[#39E879] text-[#0A0A0A]'
                            : 'text-[#b5c2bc] hover:text-white'
                        }`}
                      >
                        {code === 'en' ? 'EN' : code === 'mr' ? 'मराठी' : 'हिन्दी'}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">{sm.theme}</span>
                  <div className="flex items-center gap-1 rounded border border-white/15 bg-[#121413] p-1">
                    {(['dark', 'light'] as ThemeMode[]).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => onChange({ ...settings, theme: mode })}
                        className={`rounded px-2.5 py-1 text-xs font-semibold ${
                          settings.theme === mode
                            ? 'bg-[#00C8D7] text-[#0A0A0A]'
                            : 'text-[#b5c2bc] hover:text-white'
                        }`}
                      >
                        {mode === 'dark' ? sm.themeDark : sm.themeLight}
                      </button>
                    ))}
                  </div>
                </div>
              </section>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-[#0d0e0e] px-5 py-3">
          <button
            type="button"
            onClick={() => onChange(getDefaultSettings())}
            className="text-xs font-medium text-[#98a8a0] hover:text-white"
          >
            {t.resetDefaults}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded bg-[#39E879] px-5 py-1.5 text-xs font-bold text-[#0A0A0A] hover:bg-[#52f08d]"
          >
            {t.close}
          </button>
        </div>
      </div>
    </div>
  );
}
