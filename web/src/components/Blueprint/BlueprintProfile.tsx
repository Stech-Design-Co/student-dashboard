import { useUi } from '../../data/DataProvider.tsx'
import { ChevronDown, Gear } from '../icons.tsx'
import { BlueprintMode, NameInput } from '../Settings/SettingsMenu.tsx'

/** Your name at the foot of the sidebar, and what opens from it. The browser closes the menu on Esc or a click elsewhere. */
export function BlueprintProfile({ open, onSettings }: { open: boolean; onSettings: () => void }) {
  const { ui } = useUi()
  return (
    <>
      <button type="button" className="bp-item bp-me" popoverTarget="bp-me" aria-label={ui.name ? `Profile, ${ui.name}` : 'Profile'} title={open ? undefined : ui.name || 'Profile'}>
        <span className="bp-brand"><i>[</i><span>{open ? ui.name || 'Profile' : [...(ui.name || 'Profile')][0]}</span><i>]</i></span><ChevronDown size={13} />
      </button>
      <div id="bp-me" popover="auto" className="bp-menu bp-profile" role="dialog" aria-label="Profile">
        <label className="bp-name-in"><span className="h">Name</span>
          <NameInput />
        </label>
        <div className="bp-look"><BlueprintMode /></div>
        <button type="button" className="cm-item" onClick={e => { e.currentTarget.closest<HTMLElement>('[popover]')?.hidePopover(); onSettings() }}><Gear size={16} />All settings</button>
      </div>
    </>
  )
}
