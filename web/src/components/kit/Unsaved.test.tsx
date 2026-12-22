import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, expect, it } from 'vitest'
import { useUnsaved } from './Unsaved'

afterEach(cleanup)

function Page() {
  const { ask } = useUnsaved(true)
  return <>editing{ask}</>
}
const open = () => {
  const router = createMemoryRouter([{ path: '/list', element: 'list' }, { path: '/edit', element: <Page /> }], { initialEntries: ['/list', '/edit'] })
  render(<RouterProvider router={router} />)
  return router
}

it('goes back once the changes are discarded', async () => {
  const router = open()
  await act(() => router.navigate(-1))
  fireEvent.click(await screen.findByText('Discard'))
  await waitFor(() => expect(router.state.location.pathname).toBe('/list'))
})

it('stays when they are kept, and asks again the next time', async () => {
  const router = open()
  for (let i = 0; i < 2; i++) {
    await act(() => router.navigate(-1))
    fireEvent.click(await screen.findByText('Keep editing'))
    await waitFor(() => expect(screen.queryByText('Discard')).toBeNull())
    expect(router.state.location.pathname).toBe('/edit')
  }
})
