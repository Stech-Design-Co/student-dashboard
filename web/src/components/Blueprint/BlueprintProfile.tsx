import { useUi } from '../../data/DataProvider.tsx'
import { ChevronDown, Gear } from '../icons.tsx'
import { BlueprintAccents, BlueprintMode } from '../Settings/SettingsMenu.tsx'

/** Your name at the foot of the sidebar, and what opens from it. The browser closes the menu on Esc or a click elsewhere. */
export function BlueprintProfile({ open, onSettings }: { open: boolean; onSettings: () => void }) {
  const { ui, setName } = useUi()
  return (
    <>
      <button type="button" className="bp-item bp-me" popoverTarget="bp-me" aria-label={`Profile, ${ui.name}`} title={open ? undefined : ui.name}>
        <span className="bp-brand"><i>[</i><span>{open ? ui.name : ui.name[0]}</span><i>]</i></span><ChevronDown size={13} />
      </button>
      <div id="bp-me" popover="auto" className="bp-menu bp-profile" role="dialog" aria-label="Profile">
        <label className="bp-name-in"><span className="h">Name</span>
          <input className="gi" key={ui.name} defaultValue={ui.name} maxLength={24} spellCheck={false} autoComplete="off" onBlur={e => { setName(e.target.value); if (!e.target.value.trim()) e.target.value = ui.name }}
            onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur() }} />
        </label>
        <div className="bp-look"><BlueprintMode /><BlueprintAccents /></div>
        <button type="button" className="cm-item" onClick={e => { e.currentTarget.closest<HTMLElement>('[popover]')?.hidePopover(); onSettings() }}><Gear size={16} />All settings</button>
      </div>
    </>
  )
}
