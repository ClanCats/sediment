import { useState } from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FormDialog, TokenMade } from './FormDialog'
import { ServicePicker, picked, type Services } from './ServicePicker'

vi.mock('@/lib/queries', () => ({ useServices: () => ({ data: [{ name: 'api' }, { name: 'web' }] }) }))

describe('FormDialog', () => {
  afterEach(cleanup)
  const dialog = (dirty: boolean, onClose: () => void, onSubmit = async () => {}) =>
    render(
      <FormDialog title="A form" dirty={dirty} submit="Save" onSubmit={onSubmit} onClose={onClose}>
        <input aria-label="x" />
      </FormDialog>,
    )

  it('closes at once when nothing was typed', () => {
    const close = vi.fn()
    dialog(false, close)
    fireEvent.click(screen.getByText('Cancel'))
    expect(close).toHaveBeenCalled()
  })

  it('asks before it drops what was typed', () => {
    const close = vi.fn()
    dialog(true, close)
    fireEvent.keyDown(screen.getByLabelText('x'), { key: 'Escape' })
    expect(close).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText('Discard'))
    expect(close).toHaveBeenCalled()
  })

  it('shows why it could not be saved and stays', async () => {
    const close = vi.fn()
    dialog(true, close, async () => {
      throw new Error('name is taken')
    })
    fireEvent.click(screen.getByText('Save'))
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('name is taken'))
    expect(close).not.toHaveBeenCalled()
  })

  it('keeps a token on screen until Done', () => {
    const done = vi.fn()
    render(<TokenMade title="Token" token="secret" onDone={done} />)
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(done).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText('Done'))
    expect(done).toHaveBeenCalled()
  })
})

describe('ServicePicker', () => {
  afterEach(cleanup)

  it('tells every service from none ticked', () => {
    let now: Services = null
    function Host() {
      const [v, setV] = useState<Services>(null)
      now = v
      return <ServicePicker value={v} onChange={setV} every="All of them." />
    }
    render(<Host />)
    fireEvent.click(screen.getByText('Only these'))
    expect(now).toEqual([])
    expect(picked(now)).toBe(false)
    fireEvent.click(screen.getByText('web'))
    expect(now).toEqual(['web'])
    fireEvent.click(screen.getByText('Every service'))
    expect(now).toBeNull()
    expect(picked(now)).toBe(true)
  })
})
