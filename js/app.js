// A tiny meeting point, so screens can ask for a redraw without importing the router (which imports them).
let redraw = () => {};
export const setRefresh = (fn) => { redraw = fn; };
/** Redraws the current screen in place, keeping the scroll position. */
export const refresh = () => redraw();
