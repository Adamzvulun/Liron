import { Component, type ErrorInfo, type ReactNode } from 'react';
import { reportError } from './errorReport.ts';
import { notLoaded } from './lazyAgain.tsx';
import { guardTap } from './player/useDialogFocus.ts';
import { PlacePicture } from './places/PlacePicture.tsx';
import { BackLink } from './ui/BackLink.tsx';
import { Button } from './ui/Button.tsx';
import { Reload } from './ui/Reload.tsx';
import { reloadIfStale } from './staleTab.ts';

// Outside the component: an inline ref would take focus back on every redraw of the app.
const takeFocus = (heading: HTMLElement | null) => heading?.focus();

/**
 * If a screen throws while drawing, show a way back instead of a blank page (2026-11-04 QA
 * review, B3). Progress is saved by each activity as it finishes; a save that hasn't got through
 * is said before anything leaves the page (#1224).
 */
export class ErrorBoundary extends Component<
  {
    children: ReactNode;
    /** The app is still running around it, so the player can go on inside it. */
    inApp?: boolean;
    /** Inside a dialog that has its own way out and holds the focus: the words alone. */
    within?: boolean;
  },
  { failed: boolean; unfetched?: boolean }
> {
  state: { failed: boolean; unfetched?: boolean } = { failed: false };

  static getDerivedStateFromError(error: Error) {
    // Online, a file that didn’t come is as any crash: a tab left open across a release, say.
    return { failed: true, unfetched: notLoaded.has(error) && !navigator.onLine };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Waymark screen failed', error, info.componentStack);
    reportError(error);
    reloadIfStale(error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    // Offline, a page’s code can’t arrive: the app is whole, so it goes back and asks again (#1414).
    if (this.state.unfetched && this.props.inApp) {
      const { within } = this.props;
      const words = (
        <>
          <h1
            className="place-screen__title wood-board"
            tabIndex={-1}
            ref={within ? undefined : takeFocus}
          >
            This page didn’t load
          </h1>
          <p className="place-screen__soon wood-board">
            Check your connection, then try again.{' '}
            <Button
              kind="plain"
              onClick={(e) => {
                guardTap();
                // The button leaves: focus stays in the dialog, where Escape is heard.
                e.currentTarget
                  .closest('[role="dialog"]')
                  ?.querySelector<HTMLElement>('[data-autofocus]')
                  ?.focus();
                this.setState({ failed: false });
              }}
            >
              Try again
            </Button>
          </p>
        </>
      );
      if (within) return <div role="alert">{words}</div>;
      return (
        <main className="place-screen" data-ground="cobble" role="alert">
          <BackLink href="/">← Back to the square</BackLink>
          <PlacePicture place="gate" />
          {words}
        </main>
      );
    }
    return (
      <main className="place-screen behind-window" data-ground="cobble" role="alert">
        <PlacePicture place="gate" />
        <h1 className="place-screen__title wood-board" tabIndex={-1}>
          Something went wrong on this screen
        </h1>
        <p className="place-screen__soon wood-board">
          <Reload
            home
            anyway
            calm="Your saved progress is safe."
            inApp={this.props.inApp}
            // Around the whole app the square is a fresh page too: nothing to play on.
            warning={
              this.props.inApp
                ? undefined
                : 'Your progress isn’t all saved yet. Reloading, or “Back to the square” here, would lose it.'
            }
          />
        </p>
      </main>
    );
  }
}

/**
 * A place whose screen couldn't load or draw (a dropped connection while its code loads, say)
 * says so inside the place, with the way back still there, instead of replacing the whole app
 * (review, 2026-11-15). A failed load stays failed until the page reloads, so it offers that.
 */
export class PlaceBoundary extends Component<
  /** `back` where the place has no screen of its own around it: the card brings the way back. */
  { children: ReactNode; what?: string; back?: boolean },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Waymark place failed', error, info.componentStack);
    reportError(error);
    reloadIfStale(error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    const card = (
      <p
        className={this.props.back ? 'place-screen__soon wood-board' : 'place__loading'}
        role="alert"
      >
        {this.props.what ?? 'This place'} couldn’t open.{' '}
        <Reload anyway calm="Your saved progress is safe." />
      </p>
    );
    if (!this.props.back) return card;
    return (
      <main className="place-screen" data-ground="cobble">
        <BackLink href="/">← Back to the square</BackLink>
        {card}
      </main>
    );
  }
}

/**
 * Something extra on a screen, like the guide's cards and lines (the-guide.md, #411): if its code
 * can't load or it can't draw, it simply isn't shown, and the screen around it carries on.
 */
export class QuietBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Waymark extra failed', error, info.componentStack);
    reportError(error);
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}
