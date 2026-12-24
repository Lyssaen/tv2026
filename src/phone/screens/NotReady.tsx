/** Ce qui n'est pas encore construit. À supprimer quand `App.tsx` n'en a plus besoin. */
import type { ReactElement } from 'react'
import type { SheetName } from '../lib/nav'
import { Frame } from '../ui/Frame'
import { BackHeader } from '../ui/Header'
import { Sheet } from '../ui/Sheet'
import { Empty } from '../ui/States'

export function NotReady(): ReactElement {
  return <Empty>Cette partie de Zapp n’est pas encore prête.</Empty>
}

export function NotReadyPage(): ReactElement {
  return (
    <Frame top={<BackHeader />}>
      <NotReady />
    </Frame>
  )
}

export function NotReadySheet({ name }: { name: SheetName }): ReactElement {
  return (
    <Sheet name={name} title={name === 'menu' ? 'Menu' : 'Bientôt'}>
      <NotReady />
    </Sheet>
  )
}
