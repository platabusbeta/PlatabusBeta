import { CheckCircle2, MessageSquarePlus, Send, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { createSuggestion } from '../firebase/transitService';
import { SuggestionCategory } from '../types/transit';

const SUGGESTION_CATEGORIES: Array<{
  id: SuggestionCategory;
  label: string;
  hint: string;
}> = [
  { id: 'rutas', label: 'Rutas y paradas', hint: 'Corregir trazo, nombre o parada' },
  { id: 'mapa', label: 'Mapa y símbolos', hint: 'Colores, marcadores o lectura' },
  { id: 'datos', label: 'Colonias y horarios', hint: 'Agregar colonia o ajustar paso' },
  { id: 'funcion', label: 'Nueva función', hint: 'Ideas para mejorar la página' },
  { id: 'otro', label: 'Otro comentario', hint: 'Diseño, textos o accesibilidad' },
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
    <div className="space-y-4">
      <div className="bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-700 rounded-xl p-4 space-y-2">
        <div className="flex items-start gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-black flex items-center justify-center shrink-0">
            <MessageSquarePlus className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Buzón de Sugerencias para la Página
            </h2>
            <p className="text-xs text-slate-600 dark:text-zinc-300 mt-0.5 leading-relaxed">
              ¿Falta una colonia, hay una parada mal ubicada o te gustaría una nueva función en el sitio? Envía tu propuesta y el administrador la revisará directamente.
            </p>
          </div>
        </div>
      </div>

      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-700 rounded-xl p-4 space-y-3.5"
      >
        <div>
          <span className="block text-xs font-semibold text-slate-700 dark:text-zinc-200 mb-1.5">
            ¿Qué te gustaría mejorar o cambiar?
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            {SUGGESTION_CATEGORIES.map((item) => {
              const active = category === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setCategory(item.id)}
                  className={`text-left px-3 py-2 rounded-lg border text-xs transition-colors cursor-pointer ${
                    active
                      ? 'bg-slate-900 dark:bg-white text-white dark:text-black border-slate-900 dark:border-white'
                      : 'bg-slate-50 dark:bg-zinc-900 text-slate-800 dark:text-zinc-100 border-slate-200 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-800'
                  }`}
                >
                  <div className="font-semibold">{item.label}</div>
                  <div
                    className={`text-[10px] mt-0.5 ${
                      active ? 'text-slate-300 dark:text-zinc-700' : 'text-slate-500 dark:text-zinc-400'
                    }`}
                  >
                    {item.hint}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label
            htmlFor="suggestion-title"
            className="block text-xs font-semibold text-slate-700 dark:text-zinc-200 mb-1"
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
            className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-zinc-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900 dark:focus:ring-white bg-white dark:bg-black text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-zinc-500"
          />
        </div>

        <div>
          <label
            htmlFor="suggestion-message"
            className="block text-xs font-semibold text-slate-700 dark:text-zinc-200 mb-1"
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
            className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-zinc-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900 dark:focus:ring-white bg-white dark:bg-black text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-zinc-500"
          />
          <div className="text-[11px] text-slate-400 dark:text-zinc-400 text-right mt-0.5 font-mono-num">
            {message.length}/800
          </div>
        </div>

        <div>
          <label
            htmlFor="suggestion-author"
            className="block text-xs font-semibold text-slate-700 dark:text-zinc-200 mb-1"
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
            className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-zinc-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900 dark:focus:ring-white bg-white dark:bg-black text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-zinc-500"
          />
        </div>

        {feedback && (
          <div
            className={`rounded-lg px-3 py-2.5 text-xs border flex items-start gap-2 ${
              feedback.type === 'ok'
                ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200'
                : 'bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-700 text-rose-900 dark:text-rose-200'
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
          className="w-full py-2.5 px-4 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-black text-sm font-semibold hover:bg-slate-800 dark:hover:bg-zinc-200 disabled:bg-slate-400 dark:disabled:bg-zinc-700 inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
        >
          <Send className="w-4 h-4" />
          {submitting ? 'Enviando sugerencia...' : 'Enviar al buzón de sugerencias'}
        </button>
      </form>
    </div>
  );
}
