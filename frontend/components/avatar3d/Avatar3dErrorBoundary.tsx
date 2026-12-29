"use client";

import { Component, type ReactNode } from "react";

type Avatar3dErrorBoundaryProps = {
  children: ReactNode;
  fallback: ReactNode;
};

type Avatar3dErrorBoundaryState = {
  hasFailed: boolean;
};

// The 3D avatar must never take the page down (WebGL unavailable, model failed to load...).
export class Avatar3dErrorBoundary extends Component<Avatar3dErrorBoundaryProps, Avatar3dErrorBoundaryState> {
  state: Avatar3dErrorBoundaryState = { hasFailed: false };

  static getDerivedStateFromError(): Avatar3dErrorBoundaryState {
    return { hasFailed: true };
  }

  componentDidCatch(error: unknown) {
    console.error("Avatar 3D failed to render", error);
  }

  render() {
    return this.state.hasFailed ? this.props.fallback : this.props.children;
  }
}
