/**
 * Taking turns: work made ahead of time (the office, warmed while the GM reads the desk) waits here between its steps
 * until the page has nothing to do. Asked for in a hurry (the GM opened the door), it stops waiting at once.
 */
export interface Pace { hurry(): boolean; quiet(): boolean }

/** One turn: resolves at once in a hurry, else when the game is quiet and the browser idle. */
export function takeTurn(p: Pace, idle: (go: () => void) => void = whenIdle): Promise<void> {
  if (p.hurry()) return Promise.resolve()
  return new Promise((done) => {
    const look = (): void => {
      if (p.hurry()) done()
      else if (!p.quiet()) setTimeout(look, 100)
      else idle(() => (p.hurry() || p.quiet() ? done() : look()))
    }
    look()
  })
}

function whenIdle(go: () => void): void { requestIdleCallback(go, { timeout: 400 }) }
