import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = { hasError: false, message: '' };

  public static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'An unexpected rendering error occurred.',
    };
  }

  public componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Game runtime error caught by boundary:', error, info);
  }

  public render(): ReactNode {
    if (this.state.hasError) {
      return (
        <main className="fixed inset-0 flex items-center justify-center bg-[#161311] p-6 text-[#f4ede1]">
          <div className="hud-panel max-w-md rounded-lg p-6 text-center">
            <h1 className="font-display text-2xl font-bold text-[#df631b]">
              Unable to Launch 3D Engine
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-[#baa990]">
              {this.state.message}
            </p>
            <p className="mt-2 text-xs text-[#9b8a72]">
              Please ensure WebGL is enabled in your browser and reload.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 rounded bg-[#c95012] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#df631b] transition-colors"
            >
              Reload Game
            </button>
            <p className="mt-4 text-xs text-[#9b8a72]">A Product of HackifyPro</p>
          </div>
        </main>
      );
    }

    return this.props.children;
  }
}
