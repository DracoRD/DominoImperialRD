import { Component, type ErrorInfo, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

interface ErrorBoundaryState {
  hasError: boolean;
}

class RootErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Error de interfaz:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="fixed inset-0 flex items-center justify-center p-4 bg-[#0b1311] text-[#f5efe6]">
          <div className="max-w-sm w-full rounded-2xl bg-[#101c18] border border-[#d4af37]/50 p-6 text-center space-y-4 shadow-2xl">
            <h2 className="font-display text-xl font-bold text-[#f4d06f]">Dominó Imperial</h2>
            <p className="text-xs text-[#d5cec2]">
              Ocurrió un inconveniente temporal en la vista. Recarga para continuar jugando.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full py-2.5 rounded-xl bg-[#d4af37] text-[#111513] font-bold text-sm cursor-pointer"
            >
              Recargar Juego
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <RootErrorBoundary>
    <App />
  </RootErrorBoundary>,
);
