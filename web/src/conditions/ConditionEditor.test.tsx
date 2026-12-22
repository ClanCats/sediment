import { useState } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ConditionEditor } from './ConditionEditor'

const fields = [{ path: 'http.path', values: ['/.env', '/login'] }]

function Host({ start, seen, windows }: { start: string; seen: (text: string, done: boolean) => void; windows?: boolean }) {
  const [text, setText] = useState(start)
  return (
    <ConditionEditor
      label="When"
      value={text}
      fields={fields}
      windows={windows}
      onChange={(t, done) => {
        setText(t)
        seen(t, done)
      }}
    />
  )
}

describe('ConditionEditor', () => {
  afterEach(cleanup)

  it('leaves the text alone until a row changes', () => {
    const seen = vi.fn()
    render(<Host start={'http.path  ==  "/x"'} seen={seen} />)
    expect(seen).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText('Value'), { target: { value: '/y' } })
    expect(seen).toHaveBeenLastCalledWith("http.path == '/y'", true)
  })

  it('says when a row is not filled in', () => {
    const seen = vi.fn()
    render(<Host start="a == b" seen={seen} />)
    fireEvent.click(screen.getByText('Add condition'))
    expect(seen).toHaveBeenLastCalledWith('a == b', true)
    fireEvent.change(screen.getAllByLabelText('Attribute')[1], { target: { value: 'c' } })
    expect(seen).toHaveBeenLastCalledWith('a == b', false)
    fireEvent.change(screen.getAllByLabelText('Value')[1], { target: { value: '7' } })
    expect(seen).toHaveBeenLastCalledWith('a == b and c == 7', true)
    fireEvent.click(screen.getByLabelText('Joined with and, change to or'))
    expect(seen).toHaveBeenLastCalledWith('a == b or c == 7', true)
  })

  it('picks a field it knows with the keyboard', () => {
    const seen = vi.fn()
    render(<Host start="" seen={seen} />)
    const path = screen.getByLabelText('Attribute')
    fireEvent.focus(path)
    fireEvent.keyDown(path, { key: 'ArrowDown' })
    fireEvent.keyDown(path, { key: 'Enter' })
    expect((path as HTMLInputElement).value).toBe('http.path')
  })

  it('opens what rows cannot show as text, and says why', () => {
    render(<Host start="not exists(a)" seen={vi.fn()} />)
    expect((screen.getByLabelText('When, as text') as HTMLTextAreaElement).value).toBe('not exists(a)')
    expect(screen.getByText(/Edited as text/)).toBeTruthy()
  })

  it('turns conditions on one event into a count', () => {
    const seen = vi.fn()
    render(<Host start="a == 1 and b == 2" seen={seen} windows />)
    fireEvent.click(screen.getByText('Many events'))
    expect(seen).toHaveBeenLastCalledWith('seen(a == 1 and b == 2)', true)
  })
})
