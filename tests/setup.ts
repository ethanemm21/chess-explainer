import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

afterEach(() => cleanup())

// jsdom has no scrolling, and complains when asked to.
if (typeof window !== 'undefined') window.scrollTo = () => {}
