import * as React from "react";
import { AlertCircle, RotateCcw, Copy, Check } from "lucide-react";
import { Button } from "../ui/button.jsx";
import { Card } from "../ui/card.jsx";

export class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      errorInfo: null,
      copied: false,
    };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error("Uncaught error in component tree:", error, errorInfo);
    this.setState({ errorInfo });
  }

  componentDidUpdate(prevProps) {
    if (this.state.hasError && this.props.resetKeys && prevProps.resetKeys) {
      const changed =
        this.props.resetKeys.length !== prevProps.resetKeys.length ||
        this.props.resetKeys.some(
          (item, idx) => !Object.is(item, prevProps.resetKeys[idx]),
        );
      if (changed) {
        this.setState({ hasError: false, error: null, errorInfo: null });
      }
    }
  }

  handleReset = () => {
    this.props.onReset?.();
    this.setState({ hasError: false, error: null, errorInfo: null });
  };

  handleReload = () => {
    window.location.reload();
  };

  handleCopyDetails = async () => {
    const { error, errorInfo } = this.state;
    const text = `Error: ${error?.message || error}\n\nStack:\n${error?.stack || ""}\n\nComponent Stack:\n${errorInfo?.componentStack || ""}`;
    try {
      await navigator.clipboard.writeText(text);
      this.setState({ copied: true });
      setTimeout(() => this.setState({ copied: false }), 2000);
    } catch {
      // fallback
    }
  };

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }

      if (this.props.variant === "inline") {
        return (
          <Card className="p-6 bg-card border border-border-subtle shadow-sm rounded-xl flex flex-col items-center text-center">
            <div className="w-10 h-10 rounded-xl bg-presence-destructive/10 border border-presence-destructive/20 flex items-center justify-center mb-3 text-presence-destructive">
              <AlertCircle className="w-5 h-5" />
            </div>
            <h2 className="text-sm font-semibold text-text-main mb-1">
              {this.props.title || "Failed to load section"}
            </h2>
            <p className="text-xs text-text-muted mb-4 max-w-md">
              {this.state.error?.message ||
                "An unexpected error occurred while loading this data."}
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={this.handleReset}
              className="gap-1.5 h-8 text-xs"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Retry
            </Button>
          </Card>
        );
      }

      return (
        <div className="h-screen overflow-y-auto bg-canvas text-text-main flex items-center justify-center p-6 select-none font-sans">
          <Card className="max-w-lg w-full my-auto p-8 bg-card border border-border-subtle shadow-lg rounded-2xl flex flex-col items-center text-center">
            <div className="w-14 h-14 rounded-2xl bg-presence-destructive/10 border border-presence-destructive/20 flex items-center justify-center mb-5 text-presence-destructive">
              <AlertCircle className="w-7 h-7" />
            </div>

            <h1 className="text-xl font-bold text-text-main mb-2 tracking-tight">
              Application Error
            </h1>

            <p className="text-sm text-text-muted mb-6 leading-relaxed">
              Something went wrong while rendering this view. You can reload the
              page or copy the error details for reporting.
            </p>

            {this.state.error?.message && (
              <div className="w-full text-left bg-surface-hover/70 border border-border-subtle/80 rounded-xl p-3.5 mb-6 overflow-hidden">
                <p className="text-xs font-mono text-presence-destructive break-all line-clamp-3">
                  {this.state.error.message}
                </p>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-center gap-3 w-full">
              <Button
                variant="default"
                onClick={this.handleReload}
                className="gap-2"
              >
                <RotateCcw className="w-4 h-4" />
                Reload Page
              </Button>

              <Button
                variant="outline"
                onClick={this.handleCopyDetails}
                className="gap-2"
              >
                {this.state.copied ? (
                  <>
                    <Check className="w-4 h-4 text-google-green" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    Copy Details
                  </>
                )}
              </Button>
            </div>
          </Card>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
