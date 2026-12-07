import {createContext, useContext, useEffect, useState} from 'react'
import {AppState} from 'react-native'

import {DELVE_UNSUPPORTED} from '#/lib/delve/config'
import {MessagesEventBus} from '#/state/messages/events/agent'
import {useChatClient, useSession} from '#/state/session'

const MessagesEventBusContext = createContext<MessagesEventBus | null>(null)
MessagesEventBusContext.displayName = 'MessagesEventBusContext'

export function useMessagesEventBus() {
  const ctx = useContext(MessagesEventBusContext)
  if (!ctx) {
    throw new Error(
      'useMessagesEventBus must be used within a MessagesEventBusProvider',
    )
  }
  return ctx
}

export function MessagesEventBusProvider({
  children,
}: {
  children: React.ReactNode
}) {
  const {currentAccount} = useSession()

  if (!currentAccount) {
    return (
      <MessagesEventBusContext.Provider value={null}>
        {children}
      </MessagesEventBusContext.Provider>
    )
  }

  /*
   * Delvetown runs no chat service, so its bus is dormant: it never polls, but
   * signed-in code that subscribes to chat events (the conversation list
   * provider wraps the whole app) still gets a bus instead of throwing.
   */
  return (
    <MessagesEventBusProviderInner dormant={DELVE_UNSUPPORTED.directMessages}>
      {children}
    </MessagesEventBusProviderInner>
  )
}

export function MessagesEventBusProviderInner({
  children,
  dormant = false,
}: {
  children: React.ReactNode
  dormant?: boolean
}) {
  const chatClient = useChatClient()
  const [bus] = useState(
    () =>
      new MessagesEventBus({
        chatClient,
        dormant,
      }),
  )

  /*
   * The bus outlives the client it was constructed with: replacing the session
   * bundle (account switch, cross-tab token sync, expiry rescue) builds fresh
   * clients over the new session and disposes the old ones, so a bus still
   * holding the previous client would poll through a dead session.
   */
  useEffect(() => {
    bus.updateClient(chatClient)
  }, [bus, chatClient])

  useEffect(() => {
    bus.resume()

    return () => {
      bus.suspend()
    }
  }, [bus])

  useEffect(() => {
    const handleAppStateChange = (nextAppState: string) => {
      if (nextAppState === 'active') {
        bus.resume()
      } else {
        bus.background()
      }
    }

    const sub = AppState.addEventListener('change', handleAppStateChange)

    return () => {
      sub.remove()
    }
  }, [bus])

  return (
    <MessagesEventBusContext.Provider value={bus}>
      {children}
    </MessagesEventBusContext.Provider>
  )
}
