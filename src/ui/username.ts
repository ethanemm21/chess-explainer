const REMEMBERED = 'chess-explainer.username'

/** The last username that was found, or nothing. */
export function rememberedUsername(): string {
  try {
    return localStorage.getItem(REMEMBERED) ?? ''
  } catch {
    return '' // Storage can be switched off in the browser.
  }
}

export function rememberUsername(username: string) {
  try {
    localStorage.setItem(REMEMBERED, username)
  } catch {
    // Not remembering the name is fine.
  }
}
