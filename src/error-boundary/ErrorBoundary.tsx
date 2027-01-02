import React, { Component, type ErrorInfo, type ReactNode } from 'react';
import { View } from 'react-native';
import { EmptyState } from '../empty-state';
import { useMessages } from '../locale/messages';
import { space } from '../styles/tokens';
import { BloomThemeContext } from '../theme/BloomThemeProvider';
import { AppErrorFallback } from './AppErrorFallback';
import { ERROR_BOUNDARY_MESSAGES } from './messages';
import type { ErrorBoundaryProps } from './types';

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
  retryCount: number;
}

// A subtree failure leaves the surrounding surface and controls operational.
// Only an error outside the theme needs the self-contained app fallback.
function DefaultFallback({
  error,
  retry,
  title,
  message,
  retryLabel,
}: Pick<ErrorBoundaryProps, 'title' | 'message' | 'retryLabel'> & {
  error: Error;
  retry: () => void;
}) {
  const theme = React.useContext(BloomThemeContext);
  const { messages } = useMessages(ERROR_BOUNDARY_MESSAGES);
  if (!theme) {
    return (
      <AppErrorFallback
        error={error}
        retry={retry}
        title={title}
        message={message}
        retryLabel={retryLabel}
        showDetails={false}
        copyDetails={false}
      />
    );
  }
  const label = retryLabel ?? messages.retry;
  return (
    <EmptyState
      variant="compact"
      title={title ?? messages.title}
      description={message ?? messages.message}
      style={{ paddingHorizontal: space.md }}
      action={{ label, accessibilityLabel: label, onPress: retry }}
    />
  );
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  static displayName = 'ErrorBoundary';

  state: ErrorBoundaryState = {
    hasError: false,
    error: null,
    errorInfo: null,
    retryCount: 0,
  };

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    this.setState({ errorInfo });
    this.props.onError?.(error, errorInfo);
  }

  componentDidUpdate(previous: ErrorBoundaryProps): void {
    if (this.state.hasError && !Object.is(previous.resetKey, this.props.resetKey)) {
      this.setState({ hasError: false, error: null, errorInfo: null, retryCount: 0 });
    }
  }

  private handleRetry = (): void => {
    this.setState((prev) => ({
      hasError: false,
      error: null,
      errorInfo: null,
      retryCount: prev.retryCount + 1,
    }));
  };

  render(): ReactNode {
    const { style } = this.props;
    const shown = this.shown();
    return style === undefined ? shown : <View style={style}>{shown}</View>;
  }

  /** The content, or the fallback in its place. */
  private shown(): ReactNode {
    if (this.state.hasError && this.state.error) {
      const { fallback } = this.props;

      if (typeof fallback === 'function') {
        // Render-prop variant — invoke with error context.
        return fallback({
          error: this.state.error,
          errorInfo: this.state.errorInfo,
          retry: this.handleRetry,
          retryCount: this.state.retryCount,
        });
      }

      if (fallback !== undefined) {
        // Static ReactNode variant (backward-compatible).
        return fallback;
      }

      return (
        <DefaultFallback
          title={this.props.title}
          message={this.props.message}
          retryLabel={this.props.retryLabel}
          error={this.state.error}
          retry={this.handleRetry}
        />
      );
    }

    return this.props.children;
  }
}
