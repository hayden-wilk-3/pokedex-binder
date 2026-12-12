import { Component } from "react";

/** Shows a readable message instead of a blank screen if something crashes while drawing the app. */
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error("App crashed:", error, info?.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="boot" role="alert" style={{ padding: 24, textAlign: "center" }}>
        <p>
          <b>Something went wrong loading the binder.</b>
        </p>
        <p className="fine">{String(this.state.error?.message || this.state.error)}</p>
        <button type="button" className="btn primary" onClick={() => window.location.reload()}>
          Reload
        </button>
      </div>
    );
  }
}
