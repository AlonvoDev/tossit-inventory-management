import React from 'react';
import { Alert, Button } from '@mui/material';

interface Props {
  children: React.ReactNode;
  /** A new value clears the failure, so another screen can still open. */
  resetKey?: string;
}

/**
 * Keeps the app mounted when a lazily loaded part cannot load (dropped network, or a newer deploy
 * that removed the old file). Without it React unmounts everything and leaves a blank page.
 */
export class ChunkBoundary extends React.Component<Props, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidUpdate(previous: Props) {
    if (this.state.failed && previous.resetKey !== this.props.resetKey) this.setState({ failed: false });
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <Alert
        severity="error"
        role="alert"
        action={<Button color="inherit" sx={{ minHeight: 44 }} onClick={() => window.location.reload()}>טעינה מחדש</Button>}
      >
        חלק מהאפליקציה לא נטען. בדוק את החיבור וטען מחדש.
      </Alert>
    );
  }
}
