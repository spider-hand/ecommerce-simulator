import type { ReactNode } from 'react'

export function Header({ children }: { children?: ReactNode }) {
  return (
    <header>
      <span className="logo" aria-hidden="true">✳</span>
      <h1>Store simulator</h1>
      {children}
    </header>
  )
}
