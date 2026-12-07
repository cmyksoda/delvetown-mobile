import {Text} from 'react-native'
import {type Client} from '@atproto/lex'
import {QueryClient, QueryClientProvider} from '@tanstack/react-query'
import {act, render, screen} from '@testing-library/react-native'

import {MessagesEventBusProvider} from '#/state/messages/events'
import {ListConvosProvider} from '#/state/queries/messages/list-conversations'

const mockCall = jest.fn()
const mockChatClient = {call: mockCall} as unknown as Client
let mockSignedIn = true

jest.mock('#/state/session', () => ({
  useSession: () =>
    mockSignedIn
      ? {
          hasSession: true,
          currentAccount: {did: 'did:plc:alice', handle: 'alice.delve.town'},
        }
      : {hasSession: false, currentAccount: undefined},
  useChatClient: () => mockChatClient,
}))

// The real modules reach native-only code (Reanimated, device ids) under jest.
jest.mock('#/ageAssurance', () => ({
  useAgeAssurance: () => ({flags: {chatDisabled: false}}),
}))
jest.mock('#/analytics/identifiers', () => ({
  getDeviceId: jest.fn(),
  getSessionId: jest.fn(),
}))

function renderProviders() {
  const queryClient = new QueryClient()
  return render(
    <QueryClientProvider client={queryClient}>
      <MessagesEventBusProvider>
        <ListConvosProvider>
          <Text>home</Text>
        </ListConvosProvider>
      </MessagesEventBusProvider>
    </QueryClientProvider>,
  )
}

describe('chat providers on Delvetown, which runs no chat service', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    mockCall.mockReset()
    mockSignedIn = true
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  it('render for a signed-in account instead of throwing', () => {
    renderProviders()
    expect(screen.getByText('home')).toBeTruthy()
  })

  it('never ask the chat service for anything', async () => {
    renderProviders()
    await act(() => jest.advanceTimersByTimeAsync(5 * 60 * 1000))
    expect(mockCall).not.toHaveBeenCalled()
  })

  it('still render when signed out', () => {
    mockSignedIn = false
    renderProviders()
    expect(screen.getByText('home')).toBeTruthy()
  })
})
