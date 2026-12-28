import { motion } from 'framer-motion';
import { CheckCircle2, MessageSquarePlus, Send, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { createSuggestion } from '../firebase/transitService';
import { SuggestionCategory } from '../types/transit';

const SUGGESTION_CATEGORIES: Array<{
  id: SuggestionCategory;
  label: string;
  hint: string;
  activeCls: string;
}> = [
  {
    id: 'rutas',
    label: 'Rutas y paradas',
    hint: 'Corregir trazo, nombre o parada',
    activeCls: 'bg-[#00B894] text-white border-emerald-800 shadow-emerald-500/30',
  },
  {
    id: 'mapa',
    label: 'Mapa y símbolos',
    hint: 'Colores, marcadores o lectura',
    activeCls: 'bg-[#2563EB] text-white border-blue-900 shadow-blue-500/30',
  },
  {
    id: 'datos',
    label: 'Colonias y horarios',
    hint: 'Agregar colonia o ajustar paso',
    activeCls: 'bg-[#EC4899] text-white border-pink-800 shadow-pink-500/30',
  },
  {
    id: 'funcion',
    label: 'Nueva función',
    hint: 'Ideas para mejorar la página',
    activeCls: 'bg-violet-600 text-white border-violet-900 shadow-violet-500/30',
  },
  {
    id: 'otro',
    label: 'Otro comentario',
    hint: 'Diseño, textos o accesibilidad',
    activeCls: 'bg-[#F97316] text-white border-orange-900 shadow-orange-500/30',
  },
];

export function SuggestionBoxPanel() {
  const [category, setCategory] = useState<SuggestionCategory>('funcion');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [authorName, setAuthorName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (title.trim().length < 3 || message.trim().length < 5) {
      setFeedback({
        type: 'err',
        text: 'Por favor escribe un asunto breve (mín. 3 caracteres) y explica tu propuesta (mín. 5 caracteres).',
      });
      return;
    }

    setSubmitting(true);
    try {
      await createSuggestion({
        title,
        category,
        message,
        authorName,
      });
      setTitle('');
      setMessage('');
      setAuthorName('');
      setFeedback({
        type: 'ok',
        text: '¡Gracias! Tu sugerencia se envió al buzón de administración para mejorar la página.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'No se pudo enviar tu sugerencia en este momento. Intenta de nuevo.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="surface-card rounded-[2rem] overflow-hidden">
        <div className="bg-gradient-to-br from-violet-600 via-fuchsia-600 to-[#EC4899] hero-geo-pattern p-6 sm:p-7 text-white flex items-start gap-4 overflow-hidden">
          <div className="relative z-10 group w-12 h-12 rounded-2xl bg-[#FACC15] text-[#0F172A] border-2 border-[#0F172A] shadow-[3px_3px_0px_#0F172A] flex items-center justify-center shrink-0">
            <MessageSquarePlus className="w-6 h-6 transition-transform group-hover:rotate-6 group-hover:scale-110" />
          </div>
          <div className="relative z-10 space-y-1">
            <h2 className="text-xl sm:text-2xl font-display font-extrabold tracking-tight text-white">
              Buzón de Sugerencias para la Página
            </h2>
            <p className="text-xs sm:text-sm text-white/95 leading-relaxed font-medium">
              ¿Falta una colonia, hay una parada mal ubicada o te gustaría una nueva función en el sitio? Envía tu propuesta y el administrador la revisará directamente.
            </p>
          </div>
        </div>
      </div>

      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="surface-card rounded-[2rem] p-5 sm:p-6 space-y-5"
      >
        <div>
          <span className="block text-xs font-extrabold text-slate-800 dark:text-slate-100 mb-2.5">
            ¿Qué te gustaría mejorar o cambiar?
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {SUGGESTION_CATEGORIES.map((item) => {
              const active = category === item.id;
              return (
                <motion.button
                  key={item.id}
                  type="button"
                  whileHover={{ y: -2 }}
                  whileTap={{ y: 2, scale: 0.98 }}
                  transition={{ type: 'spring', stiffness: 420, damping: 24 }}
                  onClick={() => setCategory(item.id)}
                  className={`btn-3d text-left px-4 py-3 rounded-2xl border-2 border-b-4 text-xs cursor-pointer ${
                    active
                      ? `${item.activeCls} shadow-lg`
                      : 'bg-slate-50/90 dark:bg-slate-800/70 text-slate-900 dark:text-slate-100 border-slate-200 border-b-slate-300 dark:border-slate-700'
                  }`}
                >
                  <div className="font-extrabold">{item.label}</div>
                  <div
                    className={`text-[11px] mt-0.5 ${
                      active
                        ? 'text-white/90'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {item.hint}
                  </div>
                </motion.button>
              );
            })}
          </div>
        </div>

        <div>
          <label
            htmlFor="suggestion-title"
            className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5"
          >
            Asunto breve
          </label>
          <input
            id="suggestion-title"
            type="text"
            required
            minLength={3}
            maxLength={120}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ej. Agregar paradas de Colinas 4a sección o botón de regreso rápido"
            className="w-full h-11 px-3.5 text-sm border border-slate-200/90 dark:border-slate-700 rounded-2xl focus:outline-none focus:ring-2 focus:ring-emerald-500/35 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 transition-all"
          />
        </div>

        <div>
          <label
            htmlFor="suggestion-message"
            className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5"
          >
            Tu sugerencia detallada
          </label>
          <textarea
            id="suggestion-message"
            rows={4}
            required
            minLength={5}
            maxLength={800}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Cuéntanos qué cambiarías de la página, qué ruta o colonia falta o qué problema encontraste..."
            className="w-full px-3.5 py-2.5 text-sm border border-slate-200/90 dark:border-slate-700 rounded-2xl focus:outline-none focus:ring-2 focus:ring-emerald-500/35 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 transition-all"
          />
          <div className="text-[11px] text-slate-400 text-right mt-1 font-mono-num">
            {message.length}/800
          </div>
        </div>

        <div>
          <label
            htmlFor="suggestion-author"
            className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5"
          >
            Tu nombre o colonia (opcional)
          </label>
          <input
            id="suggestion-author"
            type="text"
            maxLength={80}
            value={authorName}
            onChange={(e) => setAuthorName(e.target.value)}
            placeholder="Ej. Usuario de Gavilanes (puedes dejarlo vacío)"
            className="w-full h-11 px-3.5 text-sm border border-slate-200/90 dark:border-slate-700 rounded-2xl focus:outline-none focus:ring-2 focus:ring-emerald-500/35 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 transition-all"
          />
        </div>

        {feedback && (
          <div
            className={`rounded-2xl px-4 py-3 text-xs border flex items-start gap-2.5 ${
              feedback.type === 'ok'
                ? 'bg-emerald-50/90 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200'
                : 'bg-rose-50/90 dark:bg-rose-950/50 border-rose-200 dark:border-rose-700 text-rose-900 dark:text-rose-200'
            }`}
          >
            {feedback.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <Sparkles className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="btn-3d shimmer-cta w-full h-13 px-5 rounded-2xl bg-gradient-to-r from-[#00B894] to-[#00CEC9] border-b-4 border-emerald-800 disabled:bg-none disabled:bg-slate-400 disabled:border-slate-500 text-white text-sm font-display font-extrabold shadow-xl shadow-emerald-500/30 inline-flex items-center justify-center gap-2 cursor-pointer"
        >
          <Send className="w-4.5 h-4.5" />
          {submitting ? 'Enviando sugerencia...' : 'Enviar al buzón de sugerencias'}
        </button>
      </form>
    </div>
  );
}
