import { Component } from 'react';

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error) {
    console.error('Application rendering error:', error);
  }

  render() {
    if (this.state.failed) {
      return <main style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24, background: '#eff4fa', color: '#11233b', fontFamily: 'Arial, sans-serif', textAlign: 'center' }}><div><h1>We hit a display issue.</h1><p>Your saved details are safe. Reload this page to continue the call.</p><button onClick={() => window.location.reload()} style={{ border: 0, background: '#3b6cff', color: '#fff', fontWeight: 700, padding: '12px 18px', cursor: 'pointer' }}>Reload app</button></div></main>;
    }
    return this.props.children;
  }
}
