/**
 * The book's opening plays once, on a cold start that lands on Welcome. It isn't played after signing out,
 * or when Welcome comes back into view.
 */
let pending = true;

/** The app started somewhere else (locked, or part-way through setup). */
export function skipOpening() {
  pending = false;
}

/** True the first time Welcome asks. */
export function takeOpening(): boolean {
  const play = pending;
  pending = false;
  return play;
}
