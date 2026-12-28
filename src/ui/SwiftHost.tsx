import { Host, type HostProps } from '@expo/ui/swift-ui';

/**
 * Holds one native SwiftUI control inside a React Native page (iOS only: import it from `.ios.tsx` files).
 *
 * A plain `Host` moves its control away from the header, the screen edges and the keyboard by itself. A control that
 * is scrolled under one of those when the keyboard opens or closes then slides out of its row, over its neighbours,
 * and stays there. Our pages already make that room, so always use this one instead.
 */
export function SwiftHost(props: Omit<HostProps, 'ignoreSafeArea'>) {
  return <Host {...props} ignoreSafeArea="all" />;
}
