import { Component, type ErrorInfo, type ReactNode } from 'react';
import { reportError } from './errorReport.ts';
import { guardTap } from './player/useDialogFocus.ts';
import { PlacePicture } from './places/PlacePicture.tsx';
import { BackLink } from './ui/BackLink.tsx';
import { Button } from './ui/Button.tsx';
import { PlaceWait } from './ui/PlaceWait.tsx';
import { Reload } from './ui/Reload.tsx';
import { filesMissing, notLoaded, reloadOrAsk } from './staleTab.ts';

// Outside the component: an inline ref would take focus back on every redraw of the app.
const takeFocus = (heading: HTMLElement | null) => heading?.focus();

// A screen whose file didn't load: no word of failure while the page reloads itself, or while it
// asks whether there is a new version (#1686).
type Version = 'asking' | 'new' | undefined;

const versionAt = (error: unknown): Version => (filesMissing(error) ? 'asking' : undefined);

const waiting = (
  <PlaceWait of="code" className="place__loading">
    Opening the doors…
  </PlaceWait>
);

function ask(boundary: Component<object, { version?: Version }>, error: Error) {
  void reloadOrAsk(error).then((isNew) =>
    boundary.setState({ version: isNew ? 'new' : undefined }),
  );
}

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
  { failed: boolean; unfetched?: boolean; version?: Version }
> {
  state: { failed: boolean; unfetched?: boolean; version?: Version } = { failed: false };

  static getDerivedStateFromError(error: Error) {
    return {
      failed: true,
      unfetched: notLoaded.has(error) && !navigator.onLine,
      version: versionAt(error),
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Waymark screen failed', error, info.componentStack);
    reportError(error);
    if (this.state.version) ask(this, error);
  }

  /**
   * In place of the screen: a page of its own, or inside the dialog that holds it. A card is a new
   * element, never the waiting line’s: a screen reader may miss a role put on one already there.
   */
  private instead(inside: ReactNode, role?: 'alert') {
    const key = role ?? 'wait';
    if (this.props.within)
      return (
        <div key={key} role={role}>
          {inside}
        </div>
      );
    return (
      <main key={key} className="place-screen" data-ground="cobble" role={role}>
        {this.props.inApp && <BackLink href="/">← Back to the square</BackLink>}
        <PlacePicture place="gate" />
        {inside}
      </main>
    );
  }

  private title(words: string) {
    return (
      <h1
        className="place-screen__title wood-board"
        tabIndex={-1}
        ref={this.props.within ? undefined : takeFocus}
      >
        {words}
      </h1>
    );
  }

  render() {
    if (!this.state.failed) return this.props.children;
    if (this.state.version === 'asking') return this.instead(waiting);
    if (this.state.version === 'new')
      return this.instead(
        <>
          {this.title('Waymark has a new version')}
          <p className="place-screen__soon wood-board">
            Reload to carry on.{' '}
            <Reload
              anyway
              warning={
                this.props.inApp
                  ? undefined
                  : 'Your progress isn’t all saved yet. Reloading would lose it.'
              }
            />
          </p>
        </>,
        'alert',
      );
    // Offline, a page’s code can’t arrive: the app is whole, so it goes back and asks again (#1414).
    if (this.state.unfetched && this.props.inApp) {
      return this.instead(
        <>
          {this.title('This page didn’t load')}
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
        </>,
        'alert',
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
  { failed: boolean; version?: Version }
> {
  state: { failed: boolean; version?: Version } = { failed: false };

  static getDerivedStateFromError(error: Error) {
    return { failed: true, version: versionAt(error) };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Waymark place failed', error, info.componentStack);
    reportError(error);
    if (this.state.version) ask(this, error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    const { version } = this.state;
    const card =
      version === 'asking' ? (
        waiting
      ) : (
        <p
          className={this.props.back ? 'place-screen__soon wood-board' : 'place__loading'}
          role="alert"
        >
          {version === 'new' ? (
            <>
              Waymark has a new version. <Reload anyway />
            </>
          ) : (
            <>
              {this.props.what ?? 'This place'} couldn’t open.{' '}
              <Reload anyway calm="Your saved progress is safe." />
            </>
          )}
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
