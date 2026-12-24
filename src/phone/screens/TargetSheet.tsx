import type { ReactElement } from 'react'
import { useNav } from '../lib/nav'
import { chooseScreen, screenStatus } from '../lib/screens'
import { usePhone } from '../lib/store'
import type { Screen } from '../lib/target'
import { ScreenIcon } from '../ui/ScreenIcon'
import { Sheet, SheetRow } from '../ui/Sheet'

const SCREENS: { screen: Screen; title: string }[] = [
  { screen: 'samsung', title: 'TV' },
  { screen: 'pc', title: 'PC' },
  { screen: 'phone', title: 'Ce téléphone' }
]

/** Le choix de l'écran de lecture. Une TV éteinte reste là, et dit quoi faire. */
export function TargetSheet(): ReactElement {
  const { back } = useNav()
  const target = usePhone((s) => s.target.screen)
  const status = usePhone((s) => SCREENS.map(({ screen }) => screenStatus(screen, s)))
  return (
    <Sheet name="target" title="Regarder sur">
      {SCREENS.map(({ screen, title }, i) => (
        <SheetRow
          key={screen}
          icon={<ScreenIcon screen={screen} />}
          title={title}
          detail={status[i]}
          selected={screen === target}
          onSelect={() => {
            chooseScreen(screen)
            back()
          }}
        />
      ))}
    </Sheet>
  )
}
