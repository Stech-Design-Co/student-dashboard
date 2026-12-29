import { useSource, useUi } from '../../data/DataProvider.tsx'
import { ChevronDown, DocsIcon, Gear, HistoryIcon, SECTION_ICONS, SheetIcon, SignOutIcon } from '../icons.tsx'
import { BlueprintMode, NameInput, type SectionId } from '../Settings/SettingsMenu.tsx'
import { useSignOut } from '../SignIn/SignOut.tsx'

/** Your name at the foot of the sidebar, and what opens from it. The browser closes the menu on Esc or a click elsewhere.
 *  onSettings: at this section, or where Settings was left. */
export function BlueprintProfile({ open, onSettings, onHistory, onImport, onDocs }: { open: boolean; onSettings: (at?: SectionId) => void; onHistory: () => void; onImport: () => void; onDocs: () => void }) {
  const { ui } = useUi(), accounts = useSource().name === 'http'
  const item = (name: string, Icon: typeof Gear, go: () => void) => (
    <button type="button" className="cm-item" onClick={e => { e.currentTarget.closest<HTMLElement>('[popover]')?.hidePopover(); go() }}><Icon size={16} />{name}</button>
  )
  return (
    <>
      <button type="button" className="bp-item bp-me" popoverTarget="bp-me" aria-label={ui.name ? `Profile, ${ui.name}` : 'Profile'} title={open ? undefined : ui.name || 'Profile'}>
        <span className="bp-brand"><i>[</i><span>{open ? ui.name || 'Profile' : [...(ui.name || 'Profile')][0]}</span><i>]</i></span><ChevronDown size={13} />
      </button>
      <div id="bp-me" popover="auto" className="bp-menu bp-profile" role="dialog" aria-label="Profile">
        <div className="bp-who">
          <label className="bp-name-in"><span className="h">Name</span>
            <NameInput />
          </label>
          <BlueprintMode />
        </div>
        <hr className="cm-sep" />
        {accounts && <>
          {item('History', HistoryIcon, onHistory)}
          {item('Import and export', SheetIcon, onImport)}
          <hr className="cm-sep" />
        </>}
        {item('Profile', SECTION_ICONS.profile, () => onSettings('profile'))}
        {accounts && item('Security', SECTION_ICONS.signin, () => onSettings('signin'))}
        {item('Appearance', SECTION_ICONS.appearance, () => onSettings('appearance'))}
        {item('All settings', Gear, () => onSettings())}
        {item('Docs', DocsIcon, onDocs)}
        {accounts && <SignOutRow />}
      </div>
    </>
  )
}

function SignOutRow() {
  const out = useSignOut()
  return (
    <>
      <hr className="cm-sep" />
      <button type="button" className="cm-item" aria-disabled={out.busy} onClick={out.go}><SignOutIcon size={16} />Sign out</button>
      {out.note}
    </>
  )
}
