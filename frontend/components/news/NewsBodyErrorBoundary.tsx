import { Component, type ReactNode } from "react";

type NewsBodyErrorBoundaryProps = {
  children: ReactNode;
  fallback: ReactNode;
};

type NewsBodyErrorBoundaryState = {
  hasFailed: boolean;
};

/** A body that cannot be rendered must not take down the rest of the post, for a reason that `canRenderMarkdown` missed. */
export class NewsBodyErrorBoundary extends Component<NewsBodyErrorBoundaryProps, NewsBodyErrorBoundaryState> {
  state: NewsBodyErrorBoundaryState = { hasFailed: false };

  static getDerivedStateFromError(): NewsBodyErrorBoundaryState {
    return { hasFailed: true };
  }

  componentDidCatch(error: unknown) {
    console.error("The body of the post failed to render", error);
  }

  render() {
    return this.state.hasFailed ? this.props.fallback : this.props.children;
  }
}
