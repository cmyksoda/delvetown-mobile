import '#/platform/markBundleStartTime'
import '#/platform/polyfills'
// Delvetown: translate app.bsky <-> town.delve before anything captures fetch
import '#/lib/delve/install'

import {registerRootComponent} from 'expo'

import App from '#/App'

registerRootComponent(App)
