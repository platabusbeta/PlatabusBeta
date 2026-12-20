import { Accessibility, RotateCcw, Type, Volume2, X } from 'lucide-react';
import { useEffect } from 'react';
import { AccessibilitySettings, SpeechRateOption, TextScaleMode } from '../types/transit';
import {
  DEFAULT_ACCESSIBILITY_SETTINGS,
  SPEECH_RATE_OPTIONS,
  TEXT_SCALE_OPTIONS,
} from '../utils/accessibility';

interface AccessibilityDrawerProps {
  open: boolean;
  settings: AccessibilitySettings;
  speechSupported: boolean;
  onClose: () => void;
  onChangeSettings: (next: AccessibilitySettings) => void;
  onTestVoice: (rate: SpeechRateOption) => void;
}

export function AccessibilityDrawer({
  open,
  settings,
  speechSupported,
  onClose,
  onChangeSettings,
  onTestVoice,
}: AccessibilityDrawerProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const setTextScale = (textScale: TextScaleMode) =>
    onChangeSettings({ ...settings, textScale });

  const setSpeechRate = (speechRate: SpeechRateOption) =>
    onChangeSettings({ ...settings, speechRate });

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="accessibility-drawer-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="platabus-panel-in w-full sm:max-w-lg max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#0D1B26] border border-[#DCE6E6] dark:border-[#243B4B] shadow-2xl">
        {/* Drag handle hint on mobile */}
        <div className="sm:hidden pt-3 pb-1 flex justify-center" aria-hidden="true">
          <div className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-600" />
        </div>

        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-[#E2EAEA] dark:border-[#1E3240]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-[#00736B]/10 dark:bg-teal-900/50 text-[#00736B] dark:text-teal-300 flex items-center justify-center shrink-0">
              <Accessibility className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="accessibility-drawer-title"
                className="text-base font-bold text-[#0B1F2E] dark:text-white leading-tight"
              >
                Accesibilidad y lectura cómoda
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                Tus ajustes se guardan automáticamente en este dispositivo.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar panel de accesibilidad"
            className="min-w-[44px] min-h-[44px] rounded-xl border border-[#DCE6E6] dark:border-[#1E3240] bg-[#F4F7F7] dark:bg-[#10202D] text-[#0B1F2E] dark:text-white flex items-center justify-center cursor-pointer hover:bg-[#E6EEEE] dark:hover:bg-[#172C3D] shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Text Scale */}
          <fieldset className="space-y-2.5">
            <legend className="text-sm font-bold text-[#0B1F2E] dark:text-white flex items-center gap-1.5">
              <Type className="w-4 h-4 text-[#00736B] dark:text-teal-400" />
              Tamaño de letra
            </legend>
            <div className="grid grid-cols-3 gap-2">
              {TEXT_SCALE_OPTIONS.map((opt) => {
                const active = settings.textScale === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setTextScale(opt.value)}
                    className={`min-h-[64px] px-2 py-2.5 rounded-2xl border-2 text-center flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#00736B] border-[#00736B] text-white shadow-sm'
                        : 'bg-[#F8FAFA] dark:bg-[#10202D] border-[#DCE6E6] dark:border-[#243B4B] text-[#0B1F2E] dark:text-white hover:border-[#00736B]'
                    }`}
                  >
                    <span className="text-lg font-extrabold leading-none">
                      {opt.shortLabel}
                    </span>
                    <span className="text-xs font-semibold leading-tight">
                      {opt.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          {/* Simple Mode Toggle */}
          <div className="rounded-2xl border border-[#DCE6E6] dark:border-[#243B4B] bg-[#F8FAFA] dark:bg-[#10202D] p-4 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm font-bold text-[#0B1F2E] dark:text-white">
                Modo Simple (Adulto Mayor)
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 leading-snug">
                Botones más grandes, mayor contraste y menos textos secundarios.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.simpleMode}
              aria-label="Activar o desactivar Modo Simple"
              onClick={() =>
                onChangeSettings({ ...settings, simpleMode: !settings.simpleMode })
              }
              className={`min-w-[60px] min-h-[36px] rounded-full p-1 transition-colors cursor-pointer shrink-0 flex items-center ${
                settings.simpleMode
                  ? 'bg-[#00736B] justify-end'
                  : 'bg-slate-300 dark:bg-slate-600 justify-start'
              }`}
            >
              <span className="w-7 h-7 rounded-full bg-white shadow-sm block" />
            </button>
          </div>

          {/* Speech Rate */}
          <fieldset className="space-y-2.5">
            <legend className="text-sm font-bold text-[#0B1F2E] dark:text-white flex items-center gap-1.5">
              <Volume2 className="w-4 h-4 text-[#00736B] dark:text-teal-400" />
              Velocidad de la voz
            </legend>
            {!speechSupported ? (
              <p className="text-xs text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-700 rounded-xl px-3 py-2.5">
                Este navegador no cuenta con lectura por voz. Puedes seguir usando la
                letra grande y la guía paso a paso visual.
              </p>
            ) : (
              <>
                <div className="grid grid-cols-3 gap-2">
                  {SPEECH_RATE_OPTIONS.map((opt) => {
                    const active = settings.speechRate === opt.value;
                    return (
                      <button
                        key={String(opt.value)}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setSpeechRate(opt.value)}
                        className={`min-h-[52px] px-2 py-2 rounded-2xl border-2 text-center cursor-pointer transition-colors ${
                          active
                            ? 'bg-[#00736B] border-[#00736B] text-white shadow-sm'
                            : 'bg-[#F8FAFA] dark:bg-[#10202D] border-[#DCE6E6] dark:border-[#243B4B] text-[#0B1F2E] dark:text-white hover:border-[#00736B]'
                        }`}
                      >
                        <div className="text-sm font-bold leading-tight">
                          {opt.label}
                        </div>
                        <div
                          className={`text-[11px] leading-tight mt-0.5 ${
                            active ? 'text-teal-50' : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {opt.value}x
                        </div>
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={() => onTestVoice(settings.speechRate)}
                  className="w-full min-h-[48px] px-4 py-2 rounded-2xl border border-[#00736B]/40 dark:border-teal-500/60 bg-emerald-50 dark:bg-teal-950/40 text-[#00736B] dark:text-teal-200 text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer hover:bg-emerald-100 dark:hover:bg-teal-900/50 transition-colors"
                >
                  <Volume2 className="w-4 h-4" />
                  Probar velocidad de voz
                </button>
              </>
            )}
          </fieldset>

          {/* Auto-read toggle */}
          {speechSupported && (
            <div className="rounded-2xl border border-[#DCE6E6] dark:border-[#243B4B] bg-[#F8FAFA] dark:bg-[#10202D] p-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-bold text-[#0B1F2E] dark:text-white">
                  Leer resultados automáticamente
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 leading-snug">
                  Narra en voz alta cada viaje que calcules o ruta que elijas.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.autoRead}
                aria-label="Activar o desactivar lectura automática"
                onClick={() =>
                  onChangeSettings({ ...settings, autoRead: !settings.autoRead })
                }
                className={`min-w-[60px] min-h-[36px] rounded-full p-1 transition-colors cursor-pointer shrink-0 flex items-center ${
                  settings.autoRead
                    ? 'bg-[#00736B] justify-end'
                    : 'bg-slate-300 dark:bg-slate-600 justify-start'
                }`}
              >
                <span className="w-7 h-7 rounded-full bg-white shadow-sm block" />
              </button>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-4 border-t border-[#E2EAEA] dark:border-[#1E3240] flex flex-wrap items-center justify-between gap-2 bg-[#F8FAFA] dark:bg-[#0B1722] rounded-b-3xl">
          <button
            type="button"
            onClick={() => onChangeSettings(DEFAULT_ACCESSIBILITY_SETTINGS)}
            className="min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-[#0B1F2E] dark:hover:text-white inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Restablecer ajustes
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[48px] px-6 py-2 rounded-2xl bg-[#00736B] hover:bg-[#005F58] text-white text-sm font-bold cursor-pointer shadow-sm transition-colors"
          >
            Listo
          </button>
        </div>
      </div>
    </div>
  );
}
