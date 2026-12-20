import React from 'react';

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error.message || 'Error inesperado en la aplicación.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F4F7F7] dark:bg-[#07121A] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white dark:bg-[#0D1B26] border border-[#E2EAEA] dark:border-[#1E3240] rounded-2xl shadow-sm p-6 space-y-3">
            <h2 className="text-lg font-bold text-[#0B1F2E] dark:text-white">
              Ocurrió un problema en la vista
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {this.state.errorMessage}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-xl bg-[#00736B] text-white text-sm font-medium hover:bg-[#005F58] dark:hover:bg-[#008C82] cursor-pointer"
            >
              Recargar aplicación
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
