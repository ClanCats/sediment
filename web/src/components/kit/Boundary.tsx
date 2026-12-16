import { Component, type ReactNode } from 'react'
import { Failure } from './frame'

/**
 * Catches what a screen throws while rendering, so one broken screen shows its error instead of
 * blanking the whole app. `reset` changes (the route) give the screen a fresh try.
 */
export class Boundary extends Component<{ reset: string; children: ReactNode }, { error: unknown; at: string }> {
  state = { error: null as unknown, at: '' }

  static getDerivedStateFromError(error: unknown) {
    return { error }
  }

  static getDerivedStateFromProps(props: { reset: string }, state: { error: unknown; at: string }) {
    if (props.reset !== state.at) return { error: null, at: props.reset }
    return null
  }

  render() {
    if (this.state.error) return <Failure error={this.state.error} retry={() => this.setState({ error: null })} className="m-6" />
    return this.props.children
  }
}
