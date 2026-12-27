import { useSource, useUi } from '../../data/DataProvider.tsx'
import { ChevronDown, Gear, HistoryIcon, SheetIcon, SignOutIcon } from '../icons.tsx'
import { BlueprintMode, NameInput } from '../Settings/SettingsMenu.tsx'
import { useSignOut } from '../SignIn/SignOut.tsx'

/** Your name at the foot of the sidebar, and what opens from it. The browser closes the menu on Esc or a click elsewhere. */
export function BlueprintProfile({ open, onSettings, onHistory, onImport }: { open: boolean; onSettings: () => void; onHistory: () => void; onImport: () => void }) {
  const { ui } = useUi(), accounts = useSource().name === 'http'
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
        {accounts && <button type="button" className="cm-item" onClick={e => { e.currentTarget.closest<HTMLElement>('[popover]')?.hidePopover(); onHistory() }}><HistoryIcon size={16} />History</button>}
        {accounts && <button type="button" className="cm-item" onClick={e => { e.currentTarget.closest<HTMLElement>('[popover]')?.hidePopover(); onImport() }}><SheetIcon size={16} />Import and export</button>}
        {accounts && <SignOutRow />}
      </div>
    </>
  )
}

function SignOutRow() {
  const out = useSignOut()
  return (
    <>
      <button type="button" className="cm-item" aria-disabled={out.busy} onClick={out.go}><SignOutIcon size={16} />Sign out</button>
      {out.note}
    </>
  )
}
