import { Component, type ReactNode } from "react";
import { translate, useLanguage } from "@/i18n";

interface Props {
  children: ReactNode;
}
interface State {
  error: Error | null;
}

/** Ловит ошибки рендера, чтобы битый граф не ронял всё приложение в белый экран. */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error("[procmat] UI error", error);
  }

  render() {
    if (this.state.error) {
      const language = useLanguage.getState().language;
      const t = (text: string) => translate(language, text);
      return (
        <div className="flex h-full w-full flex-col items-center justify-center gap-3 p-6 text-center">
          <div className="text-[13px]">{t("Что-то пошло не так при отрисовке интерфейса")}</div>
          <pre className="mono max-w-lg overflow-auto whitespace-pre-wrap text-[10.5px] text-dim">
            {this.state.error.message}
          </pre>
          <button onClick={() => this.setState({ error: null })}>{t("Попробовать снова")}</button>
          <button onClick={() => location.reload()}>{t("Перезагрузить страницу")}</button>
        </div>
      );
    }
    return this.props.children;
  }
}
