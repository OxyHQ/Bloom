package so.oxy.bloom;

import android.view.View;
import android.view.ViewGroup;
import android.view.ViewTreeObserver;

/** Forwards a source window's draws to the existing blur display lists in another window. */
public final class CrossWindowBlurUpdates implements ViewTreeObserver.OnDrawListener {
  private final ViewGroup destination;
  private ViewTreeObserver observer;

  public CrossWindowBlurUpdates(ViewGroup destination) {
    this.destination = destination;
  }

  public void bind(View source) {
    ViewTreeObserver next = source != null && source.isAttachedToWindow()
        && destination.isAttachedToWindow() && source.getRootView() != destination.getRootView()
        ? source.getViewTreeObserver() : null;
    if (next == observer) return;
    disconnect();
    if (next != null && next.isAlive()) {
      observer = next;
      observer.addOnDrawListener(this);
    }
  }

  public void disconnect() {
    if (observer != null && observer.isAlive()) observer.removeOnDrawListener(this);
    observer = null;
  }

  @Override public void onDraw() {
    if (!destination.isShown() || destination.getWindowVisibility() != View.VISIBLE) return;
    // The subtree is just the blur view and its wrappers. Redrawing the decor alone
    // would reuse the blur's stale display list. Never traverse the source tree.
    for (int i = 0; i < destination.getChildCount(); i++) refresh(destination.getChildAt(i));
  }

  private static void refresh(View view) {
    if (!view.willNotDraw()) view.postInvalidateOnAnimation();
    if (view instanceof ViewGroup) {
      ViewGroup group = (ViewGroup) view;
      for (int i = 0; i < group.getChildCount(); i++) refresh(group.getChildAt(i));
    }
  }
}
