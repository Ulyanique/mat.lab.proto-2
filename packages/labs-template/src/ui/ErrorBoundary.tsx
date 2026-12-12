import { Component, type ReactNode } from "react";

/** LABS-стандарт: ошибка рендера не роняет приложение в белый экран */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: string | null }> {
  state = { error: null as string | null };

  static getDerivedStateFromError(e: unknown) {
    return { error: e instanceof Error ? e.message : String(e) };
  }

  render() {
    if (this.state.error) {
      return (
        <div className="flex h-full flex-col items-center justify-center gap-3 bg-bg0 p-8 text-center">
          <div className="lbl">Ошибка</div>
          <div className="max-w-lg break-words text-dim">{this.state.error}</div>
          <button onClick={() => this.setState({ error: null })}>Перезапустить</button>
        </div>
      );
    }
    return this.props.children;
  }
}
