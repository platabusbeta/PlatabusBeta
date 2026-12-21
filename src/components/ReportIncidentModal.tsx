import { Crosshair, MapPin, Megaphone, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ROUTE_CATALOG } from '../data/platabusNetwork';
import { CitizenReportCategory } from '../types/transit';
import { CITIZEN_REPORT_CATEGORY_LIST } from '../utils/citizenReports';

interface ReportIncidentModalProps {
  open: boolean;
  initialCoords: { lat: number; lng: number } | null;
  defaultRouteCode?: string | null;
  onClose: () => void;
  onPickOnMap: () => void;
  onSubmit: (payload: {
    category: CitizenReportCategory;
    routeCode: string | null;
    note: string;
    lat: number;
    lng: number;
  }) => void;
}

export function ReportIncidentModal({
  open,
  initialCoords,
  defaultRouteCode = null,
  onClose,
  onPickOnMap,
  onSubmit,
}: ReportIncidentModalProps) {
  const [category, setCategory] = useState<CitizenReportCategory>('retraso');
  const [routeCode, setRouteCode] = useState<string>(defaultRouteCode ?? '');
  const [note, setNote] = useState('');

  useEffect(() => {
    if (open) {
      setRouteCode(defaultRouteCode ?? '');
    }
  }, [open, defaultRouteCode]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const coords = initialCoords ?? { lat: 22.768, lng: -102.573 };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit({
      category,
      routeCode: routeCode || null,
      note,
      lat: coords.lat,
      lng: coords.lng,
    });
    setNote('');
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-incident-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="platabus-panel-in w-full sm:max-w-md max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#0D1B26] border border-[#DCE6E6] dark:border-[#243B4B] shadow-2xl"
      >
        <div className="sm:hidden pt-3 pb-1 flex justify-center" aria-hidden="true">
          <div className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-600" />
        </div>

        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-[#E2EAEA] dark:border-[#1E3240]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#00736B]/10 dark:bg-teal-900/50 text-[#00736B] dark:text-teal-300 flex items-center justify-center shrink-0">
              <Megaphone className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="report-incident-title"
                className="text-base font-bold text-[#0B1F2E] dark:text-white leading-tight"
              >
                Reportar incidente
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-300 mt-0.5">
                Avisa a otros usuarios (guardado local por ahora).
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar reporte de incidente"
            className="min-w-[40px] min-h-[40px] rounded-xl border border-[#DCE6E6] dark:border-[#1E3240] bg-[#F4F7F7] dark:bg-[#10202D] text-[#0B1F2E] dark:text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* 1-Click Categories */}
          <fieldset className="space-y-2">
            <legend className="text-xs font-bold text-[#0B1F2E] dark:text-white uppercase tracking-wide">
              ¿Qué está pasando?
            </legend>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {CITIZEN_REPORT_CATEGORY_LIST.map((cat) => {
                const selected = category === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setCategory(cat.id)}
                    className={`min-h-[60px] px-2.5 py-2 rounded-2xl border-2 flex flex-col items-center justify-center gap-1 text-center cursor-pointer transition-all ${
                      selected
                        ? 'border-[#00736B] dark:border-teal-400 bg-emerald-50 dark:bg-teal-950/60 shadow-xs'
                        : 'border-[#E2EAEA] dark:border-[#1E3240] bg-[#F8FAFA] dark:bg-[#10202D] hover:border-[#00736B]/50'
                    }`}
                  >
                    <span
                      className="w-6 h-6 rounded-full text-white flex items-center justify-center shrink-0"
                      style={{ backgroundColor: cat.color }}
                      dangerouslySetInnerHTML={{
                        __html: `<svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">${cat.svgPath}</svg>`,
                      }}
                    />
                    <span className="text-xs font-bold text-[#0B1F2E] dark:text-white leading-tight">
                      {cat.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          {/* Optional Route Selector */}
          <div>
            <label
              htmlFor="report-route-select"
              className="block text-xs font-bold text-[#0B1F2E] dark:text-white mb-1"
            >
              Ruta afectada (opcional)
            </label>
            <select
              id="report-route-select"
              value={routeCode}
              onChange={(e) => setRouteCode(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 text-xs border border-[#DCE6E6] dark:border-[#1E3240] rounded-xl bg-white dark:bg-[#0B1722] text-[#0B1F2E] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00736B]/30"
            >
              <option value="">General / No específica</option>
              {ROUTE_CATALOG.map((r) => (
                <option key={r.code} value={r.code}>
                  {r.code} — {r.name}
                </option>
              ))}
            </select>
          </div>

          {/* Location Picker */}
          <div className="rounded-xl border border-[#DCE6E6] dark:border-[#1E3240] bg-[#F8FAFA] dark:bg-[#10202D] p-3 flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 text-xs">
              <div className="font-bold text-[#0B1F2E] dark:text-white flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-[#00736B] dark:text-teal-400 shrink-0" />
                Ubicación del reporte
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num">
                {coords.lat.toFixed(4)}, {coords.lng.toFixed(4)}
              </div>
            </div>
            <button
              type="button"
              onClick={onPickOnMap}
              className="min-h-[38px] px-3 py-1.5 rounded-xl border border-[#00736B]/40 dark:border-teal-400 bg-white dark:bg-[#0D1B26] text-[#00736B] dark:text-teal-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:bg-emerald-50 dark:hover:bg-teal-950/40"
            >
              <Crosshair className="w-3.5 h-3.5" />
              Tocar en el mapa
            </button>
          </div>

          {/* Optional Note */}
          <div>
            <label
              htmlFor="report-note-input"
              className="block text-xs font-bold text-[#0B1F2E] dark:text-white mb-1"
            >
              Nota breve (opcional)
            </label>
            <textarea
              id="report-note-input"
              rows={2}
              maxLength={180}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ej. Fila larga frente a Plaza Bicentenario, obra en carril derecho..."
              className="w-full px-3 py-2 text-xs border border-[#DCE6E6] dark:border-[#1E3240] rounded-xl bg-white dark:bg-[#0B1722] text-[#0B1F2E] dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#00736B]/30 resize-none"
            />
          </div>
        </div>

        <div className="px-5 py-4 border-t border-[#E2EAEA] dark:border-[#1E3240] flex items-center justify-end gap-2 bg-[#F8FAFA] dark:bg-[#0B1722] rounded-b-3xl">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 py-2 rounded-xl border border-[#DCE6E6] dark:border-[#1E3240] bg-white dark:bg-[#10202D] text-[#0B1F2E] dark:text-white text-xs font-semibold cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            className="min-h-[44px] px-5 py-2 rounded-xl bg-[#00736B] hover:bg-[#005F58] text-white text-xs font-bold cursor-pointer shadow-sm transition-colors"
          >
            Publicar reporte
          </button>
        </div>
      </form>
    </div>
  );
}
